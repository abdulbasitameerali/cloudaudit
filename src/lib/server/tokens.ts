import { createHash, randomBytes } from "node:crypto";
import type { AuthTokenType } from "@prisma/client";
import { prisma } from "./prisma";

const TTL_MS: Record<AuthTokenType, number> = {
  VERIFY_EMAIL: 24 * 60 * 60 * 1000, // 24 hours
  RESET_PASSWORD: 60 * 60 * 1000, // 1 hour
};

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

/**
 * Creates a single-use token and returns the raw value (goes only into the email link).
 * Older unused tokens of the same type are invalidated, so only the newest link works.
 */
export async function issueToken(userId: string, type: AuthTokenType): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({ data: { userId, type, tokenHash: hash(raw), expiresAt: new Date(Date.now() + TTL_MS[type]) } }),
  ]);
  return raw;
}

/**
 * Marks the token used and returns its user id, or null if it is unknown, expired, already used
 * or of another type. Atomic, so the same link can't be redeemed twice in parallel.
 */
export async function consumeToken(raw: string, type: AuthTokenType): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return null;
  const tokenHash = hash(raw);
  const { count } = await prisma.authToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  const token = await prisma.authToken.findUnique({ where: { tokenHash }, select: { userId: true } });
  return token?.userId ?? null;
}
