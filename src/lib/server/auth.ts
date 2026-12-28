import { emailVerificationRequired } from "@/lib/server/env";
import { cookies } from "next/headers";
import { cache } from "react";
import { ApiError } from "./errors";
import { prisma } from "./prisma";
import { SESSION_COOKIE, verifySessionClaims } from "./session";

export interface SessionUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Full session check: valid signature AND the user still exists AND the session's tokenVersion is
 * current (not revoked by a password reset or "log out everywhere"). Cached per request.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const claims = await verifySessionClaims((await cookies()).get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: { id: true, email: true, emailVerifiedAt: true, tokenVersion: true },
  });
  if (!user || user.tokenVersion !== claims.tokenVersion) return null;
  return { id: user.id, email: user.email, emailVerified: user.emailVerifiedAt !== null || !emailVerificationRequired() };
});

export async function getUserId(): Promise<string | null> {
  return (await getSessionUser())?.id ?? null;
}

/** Returns the logged-in user's id or throws 401. Every tenant-scoped query must use this id. */
export async function requireUserId(): Promise<string> {
  return (await requireUser()).id;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "Please log in");
  return user;
}

/** For actions that touch real cloud accounts. */
export async function requireVerifiedUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.emailVerified) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Verify your email address before connecting a cloud account");
  return user;
}
