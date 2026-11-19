import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/server/prisma";
import { requireVerifiedUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { connectionSelect } from "@/lib/server/connections";
import { enforceLimit } from "@/lib/server/rate-limit";
import { checkGcpKey, gcpKeySchema } from "@/lib/gcp/live-scan";
import { ScanAuthError } from "@/lib/scanners/types";

export const runtime = "nodejs";

const bodySchema = z.object({ keyJson: z.string().min(50, "Paste the whole key file").max(20_000, "This file is too large to be a key file") });

/**
 * POST /api/connections/gcp { keyJson } — saves a Google Cloud service-account key after checking it
 * can read the project. Only the fields needed to sign in are kept, encrypted with AES-256-GCM.
 * Saving the same service account again replaces its key.
 */
export const POST = withErrors(async (req: Request) => {
  const { id: userId } = await requireVerifiedUser();
  await enforceLimit("scan-live:user", userId);
  const { keyJson } = bodySchema.parse(await req.json().catch(() => ({})));

  let raw: unknown;
  try {
    raw = JSON.parse(keyJson);
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid input", [{ path: "keyJson", message: "This is not valid JSON. Paste the downloaded .json key file." }]);
  }
  const parsed = gcpKeySchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Invalid input", [{ path: "keyJson", message: parsed.error.issues[0].message }]);
  const key = parsed.data;

  try {
    await checkGcpKey(key);
  } catch (e) {
    if (e instanceof ScanAuthError) throw new ApiError(400, "CONNECTION_FAILED", e.message);
    throw e;
  }

  const label = `${key.project_id} (${key.client_email.split("@")[0]})`;
  const data = {
    encryptedPayload: encrypt(JSON.stringify(key)), label,
    keyHint: (key.private_key_id ?? "").slice(-4) || null,
  };
  const existing = await prisma.cloudCredential.findFirst({ where: { userId, provider: "gcp", label }, select: { id: true } });
  const connection = existing
    ? await prisma.cloudCredential.update({ where: { id: existing.id }, data, select: connectionSelect })
    : await prisma.cloudCredential.create({ data: { userId, provider: "gcp", type: "SERVICE_ACCOUNT", region: "global", ...data }, select: connectionSelect });
  return NextResponse.json({ connection }, { status: existing ? 200 : 201 });
});
