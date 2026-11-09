import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireVerifiedUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { getOrCreateExternalId } from "@/lib/server/connections";
import { liveScanSchema, type LiveScanInput } from "@/lib/validation";
import { AwsAuthError, scanAws } from "@/lib/aws/live-scan";
import { AssumeRoleError, assumeCustomerRole, cloudAuditAccountId } from "@/lib/aws/assume-role";
import type { AwsCredentials } from "@/lib/aws/config";
import { computeScore, runRules } from "@/lib/engine";
import { enforceLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Resolves the input to AWS credentials and the connection (if any) the scan is linked to. */
async function resolveAccess(userId: string, input: LiveScanInput): Promise<{ creds: AwsCredentials; credentialId: string | null; label: string }> {
  if (input.method === "role") {
    if (!cloudAuditAccountId()) throw new ApiError(503, "ROLE_SCAN_DISABLED", "Role-based scanning is not configured on this server");
    const externalId = await getOrCreateExternalId(userId);
    let creds: AwsCredentials;
    try {
      creds = await assumeCustomerRole({ roleArn: input.roleArn, externalId, userId });
    } catch (e) {
      if (e instanceof AssumeRoleError) throw new ApiError(400, "AWS_ROLE_ASSUME_FAILED", e.message);
      throw e;
    }
    // Remember the role (an ARN is not a secret) so it can be reused and deleted from settings.
    const existing = await prisma.cloudCredential.findFirst({ where: { userId, type: "ROLE", roleArn: input.roleArn }, select: { id: true } });
    const credentialId = existing?.id ?? (await prisma.cloudCredential.create({
      data: { userId, provider: "aws", type: "ROLE", roleArn: input.roleArn, region: input.region },
      select: { id: true },
    })).id;
    const account = input.roleArn.split(":")[4];
    return { creds, credentialId, label: `AWS ${account} ${input.region} (role)` };
  }

  const creds = { accessKeyId: input.accessKeyId, secretAccessKey: input.secretAccessKey };
  const hint = input.accessKeyId.slice(-4);
  let credentialId: string | null = null;
  if (input.saveKeys) {
    credentialId = (await prisma.cloudCredential.create({
      data: { userId, provider: "aws", type: "ACCESS_KEY", region: input.region, keyHint: hint, encryptedPayload: encrypt(JSON.stringify(creds)) },
      select: { id: true },
    })).id;
  }
  return { creds, credentialId, label: `AWS ${input.region} (…${hint})` };
}

/**
 * POST /api/scans/live
 * - `{ method: "role", roleArn, region }` (recommended): assumes the user's read-only role. No secrets stored.
 * - `{ method: "keys", accessKeyId, secretAccessKey, region, saveKeys? }`: keys are used once and kept
 *   only if saveKeys is true, and then only as AES-256-GCM ciphertext.
 */
export const POST = withErrors(async (req: Request) => {
  // Scanning a real cloud account needs a verified email (config uploads don't).
  const { id: userId } = await requireVerifiedUser();
  await enforceLimit("scan-live:user", userId);
  const input = liveScanSchema.parse(await req.json().catch(() => ({})));
  const { creds, credentialId, label } = await resolveAccess(userId, input);

  const scan = await prisma.scan.create({
    data: { userId, mode: "LIVE", provider: "aws", status: "RUNNING", credentialId, fileName: label },
    select: { id: true },
  });

  try {
    const { resources, warnings } = await scanAws(creds, input.region);
    const findings = runRules(resources);
    const done = await prisma.scan.update({
      where: { id: scan.id },
      data: { status: "COMPLETED", score: computeScore(findings), resourceCount: resources.length, warnings, findings: { create: findings } },
      select: { id: true, provider: true, score: true, status: true, resourceCount: true, warnings: true, createdAt: true, _count: { select: { findings: true } } },
    });
    return NextResponse.json({ scan: done }, { status: 201 });
  } catch (e) {
    await prisma.scan.update({ where: { id: scan.id }, data: { status: "FAILED" } });
    if (e instanceof AwsAuthError) throw new ApiError(400, "AWS_AUTH_FAILED", e.message);
    throw e;
  }
});
