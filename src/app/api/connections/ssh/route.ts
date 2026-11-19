import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/server/prisma";
import { requireVerifiedUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { connectionSelect } from "@/lib/server/connections";
import { enforceLimit } from "@/lib/server/rate-limit";
import { readHostFingerprint, scanHost, sshKeySchema } from "@/lib/ssh/live-scan";
import { RetryableScanError, ScanAuthError } from "@/lib/scanners/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = sshKeySchema.and(z.object({ hostKeyFingerprint: z.string().regex(/^SHA256:[A-Za-z0-9+/]{43}$/).optional() }));

/**
 * POST /api/connections/ssh { host, port, username, privateKey, passphrase?, hostKeyFingerprint? }
 * Two steps, like `ssh` itself on first connect:
 * 1. Without hostKeyFingerprint: reads the server's host key (no login) and answers 409 CONFIRM_REQUIRED
 *    with the fingerprint, for the user to compare with the server.
 * 2. With the confirmed fingerprint: logs in with the key (host key pinned), runs the read-only checks
 *    once to prove it works, then saves the connection with the key encrypted (AES-256-GCM).
 */
export const POST = withErrors(async (req: Request) => {
  const { id: userId } = await requireVerifiedUser();
  await enforceLimit("scan-live:user", userId);
  const { hostKeyFingerprint, ...key } = bodySchema.parse(await req.json().catch(() => ({})));
  const ssh = sshKeySchema.parse(key);

  try {
    if (!hostKeyFingerprint) {
      const seen = await readHostFingerprint(ssh);
      throw new ApiError(409, "CONFIRM_REQUIRED", "Confirm the server's host key", {
        confirm: {
          field: "hostKeyFingerprint", value: seen,
          message: `Check this is your server: on it, run "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" (or the rsa/ecdsa key) and compare. CloudAudit will refuse to connect if it ever changes.`,
        },
      });
    }
    await scanHost(ssh, hostKeyFingerprint);
  } catch (e) {
    if (e instanceof ScanAuthError || e instanceof RetryableScanError) throw new ApiError(400, "CONNECTION_FAILED", e.message);
    throw e;
  }

  const label = `${ssh.username}@${ssh.host}:${ssh.port}`;
  const data = { encryptedPayload: encrypt(JSON.stringify(ssh)), hostKeyFingerprint, keyHint: null };
  const existing = await prisma.cloudCredential.findFirst({ where: { userId, provider: "ssh", label }, select: { id: true } });
  const connection = existing
    ? await prisma.cloudCredential.update({ where: { id: existing.id }, data, select: connectionSelect })
    : await prisma.cloudCredential.create({ data: { userId, provider: "ssh", type: "SSH_KEY", region: "-", label, ...data }, select: connectionSelect });
  return NextResponse.json({ connection }, { status: existing ? 200 : 201 });
});
