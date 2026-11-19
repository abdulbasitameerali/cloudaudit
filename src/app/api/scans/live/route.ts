import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireVerifiedUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { getOrCreateExternalId } from "@/lib/server/connections";
import { enforceLimit } from "@/lib/server/rate-limit";
import { liveScanSchema } from "@/lib/validation";
import { listEnabledRegions } from "@/lib/aws/live-scan";
import { AssumeRoleError, assumeCustomerRole, cloudAuditAccountId } from "@/lib/aws/assume-role";
import type { AwsCredentials } from "@/lib/aws/config";
import { createLiveScan, loadConnection, sealCredentials, type JobAuth } from "@/lib/jobs/scan-jobs";
import { scannerFor } from "@/lib/scanners";
import { ScanAuthError } from "@/lib/scanners/types";
import { enqueueScanParts } from "@/lib/jobs/queue";

export const runtime = "nodejs";
// Without QStash (simple mode) the scan parts run in this function after the 202 response.
export const maxDuration = 60;

const AUTH_REJECTED = ["InvalidClientTokenId", "SignatureDoesNotMatch", "InvalidAccessKeyId", "UnrecognizedClientException", "ExpiredToken", "AuthFailure"];

/** Read-only call that both checks the credentials work and finds the regions to scan. */
async function regionsFor(creds: AwsCredentials, allRegions: boolean, region: string): Promise<string[]> {
  try {
    const enabled = await listEnabledRegions(creds);
    if (!allRegions) {
      if (enabled.length && !enabled.includes(region)) throw new ApiError(400, "VALIDATION_ERROR", "Invalid input", [{ path: "region", message: `${region} isn't enabled in this account` }]);
      return [region];
    }
    return enabled.length ? enabled : [region];
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const name = (e as { name?: string })?.name ?? "";
    if (AUTH_REJECTED.includes(name)) throw new ApiError(400, "AWS_AUTH_FAILED", "AWS rejected these credentials");
    // e.g. no ec2:DescribeRegions permission: fall back to the chosen region only.
    return [region];
  }
}

/**
 * POST /api/scans/live — starts a background scan and returns 202 with the scan id; poll
 * GET /api/scans/:id until status is COMPLETED or FAILED.
 * - `{ method: "role", roleArn, region, allRegions? }` (recommended): assumes the user's read-only role.
 * - `{ method: "keys", accessKeyId, secretAccessKey, region, allRegions?, saveKeys? }`: keys are used for
 *   this scan only (sealed with AES-256-GCM inside the queued jobs) unless saveKeys is true.
 * - `{ method: "connection", credentialId }`: a saved Google Cloud, Azure or SSH connection.
 * allRegions defaults to true: every region enabled in the account.
 */
export const POST = withErrors(async (req: Request) => {
  // Scanning a real cloud account needs a verified email (config uploads don't).
  const { id: userId } = await requireVerifiedUser();
  await enforceLimit("scan-live:user", userId);
  const input = liveScanSchema.parse(await req.json().catch(() => ({})));

  if (input.method === "connection") {
    const conn = await loadConnection(userId, input.credentialId);
    if (!conn || conn.provider === "aws") throw new ApiError(404, "NOT_FOUND", "Connection not found");
    const scanner = scannerFor(conn.provider);
    let keys: string[];
    try {
      keys = await scanner.planParts!(conn.auth);
    } catch (e) {
      if (e instanceof ScanAuthError) throw new ApiError(400, "CONNECTION_FAILED", e.message);
      throw e;
    }
    const { scanId, jobs } = await createLiveScan({
      userId, credentialId: input.credentialId, auth: { credentialId: input.credentialId },
      provider: conn.provider, keys, label: conn.label ?? conn.provider,
    });
    await enqueueScanParts(jobs);
    return NextResponse.json({ scan: { id: scanId, status: "RUNNING", regions: [], parts: jobs.length } }, { status: 202 });
  }

  let creds: AwsCredentials;
  let credentialId: string | null = null;
  let auth: JobAuth;
  let label: string;

  if (input.method === "role") {
    if (!cloudAuditAccountId()) throw new ApiError(503, "ROLE_SCAN_DISABLED", "Role-based scanning is not configured on this server");
    try {
      creds = await assumeCustomerRole({ roleArn: input.roleArn, externalId: await getOrCreateExternalId(userId), userId });
    } catch (e) {
      if (e instanceof AssumeRoleError) throw new ApiError(400, "AWS_ROLE_ASSUME_FAILED", e.message);
      throw e;
    }
    // Remember the role (an ARN is not a secret) so workers can re-assume it and the user can delete it.
    const existing = await prisma.cloudCredential.findFirst({ where: { userId, type: "ROLE", roleArn: input.roleArn }, select: { id: true } });
    credentialId = existing?.id ?? (await prisma.cloudCredential.create({
      data: { userId, provider: "aws", type: "ROLE", roleArn: input.roleArn, region: input.region }, select: { id: true },
    })).id;
    auth = { credentialId };
    label = `AWS ${input.roleArn.split(":")[4]} (role)`;
  } else {
    creds = { accessKeyId: input.accessKeyId, secretAccessKey: input.secretAccessKey };
    label = `AWS (…${input.accessKeyId.slice(-4)})`;
    auth = sealCredentials(creds); // replaced below if the user saves the keys
  }

  const regions = await regionsFor(creds, input.allRegions, input.region);

  // Save keys only after AWS accepted them.
  if (input.method === "keys" && input.saveKeys) {
    credentialId = (await prisma.cloudCredential.create({
      data: { userId, provider: "aws", type: "ACCESS_KEY", region: input.region, keyHint: input.accessKeyId.slice(-4), encryptedPayload: encrypt(JSON.stringify(creds)) },
      select: { id: true },
    })).id;
    auth = { credentialId };
  }

  const { scanId, jobs } = await createLiveScan({
    userId, credentialId, auth, regions,
    label: `${label} · ${regions.length === 1 ? regions[0] : `${regions.length} regions`}`,
  });
  await enqueueScanParts(jobs);
  return NextResponse.json({ scan: { id: scanId, status: "RUNNING", regions, parts: jobs.length } }, { status: 202 });
});
