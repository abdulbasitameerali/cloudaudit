/**
 * Live scans as background jobs. A scan is split into parts ("global" for S3 + IAM, "region:<name>"
 * for EC2 + RDS). Each part runs as its own queue job, so no single request has to scan a whole
 * account within the serverless time limit. Parts are idempotent: a part is written once, so queue
 * retries never duplicate findings. The last part to finish computes the score.
 */
import { prisma } from "../server/prisma";
import { decrypt, encrypt } from "../server/crypto";
import { computeScore, runRules } from "../engine";
import { AssumeRoleError, assumeCustomerRole } from "../aws/assume-role";
import { AwsAuthError, RetryableAwsError, scanGlobalPart, scanRegionPart, type LiveScanOutput } from "../aws/live-scan";
import type { AwsCredentials } from "../aws/config";

export const MAX_ATTEMPTS = 3;
/** A scan still RUNNING after this long is closed with whatever parts finished. */
export const SCAN_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * How a worker gets credentials. Never contains plaintext secrets:
 * - credentialId: a saved role or saved key connection (looked up and decrypted/assumed by the worker)
 * - sealed: one-off access keys, AES-256-GCM encrypted, so the queue only ever sees ciphertext
 */
export type JobAuth = { credentialId: string } | { sealed: string };

export interface ScanPartJob {
  scanId: string;
  partKey: string;
  auth: JobAuth;
}

export const sealCredentials = (creds: AwsCredentials): JobAuth => ({ sealed: encrypt(JSON.stringify(creds)) });

export const partKeys = (regions: string[]) => ["global", ...regions.map((r) => `region:${r}`)];

/** Creates the scan and its parts. Returns the jobs to enqueue. */
export async function createLiveScan(params: {
  userId: string; label: string; regions: string[]; credentialId: string | null; auth: JobAuth;
}): Promise<{ scanId: string; jobs: ScanPartJob[] }> {
  const keys = partKeys(params.regions);
  const scan = await prisma.scan.create({
    data: {
      userId: params.userId, mode: "LIVE", provider: "aws", status: "RUNNING", credentialId: params.credentialId,
      fileName: params.label, regions: params.regions,
      parts: { create: keys.map((key) => ({ key })) },
    },
    select: { id: true },
  });
  return { scanId: scan.id, jobs: keys.map((partKey) => ({ scanId: scan.id, partKey, auth: params.auth })) };
}

async function resolveCredentials(scanId: string, auth: JobAuth): Promise<AwsCredentials> {
  if ("sealed" in auth) return JSON.parse(decrypt(auth.sealed));
  const cred = await prisma.cloudCredential.findFirst({
    // Scoped through the scan: a job can only use a connection owned by the scan's user.
    where: { id: auth.credentialId, user: { scans: { some: { id: scanId } } } },
    select: { type: true, roleArn: true, encryptedPayload: true, userId: true, user: { select: { awsExternalId: true } } },
  });
  if (!cred) throw new AwsAuthError("The connection used for this scan was deleted");
  if (cred.type === "ROLE") {
    if (!cred.roleArn || !cred.user.awsExternalId) throw new AwsAuthError("Role connection is incomplete");
    try {
      return await assumeCustomerRole({ roleArn: cred.roleArn, externalId: cred.user.awsExternalId, userId: cred.userId });
    } catch (e) {
      if (e instanceof AssumeRoleError) throw new AwsAuthError(e.message);
      throw e;
    }
  }
  if (!cred.encryptedPayload) throw new AwsAuthError("Saved keys are missing");
  return JSON.parse(decrypt(cred.encryptedPayload));
}

function runPart(creds: AwsCredentials, partKey: string): Promise<LiveScanOutput> {
  if (partKey === "global") return scanGlobalPart(creds);
  if (partKey.startsWith("region:")) return scanRegionPart(creds, partKey.slice("region:".length));
  throw new Error(`Unknown scan part "${partKey}"`);
}

export type PartOutcome = "done" | "skipped" | "failed" | "retry";

/**
 * Runs one part. Returns "retry" when the queue should try again later (transient error and attempts
 * left); every other outcome is final. Safe to call more than once for the same part.
 */
export async function runScanPart(job: ScanPartJob): Promise<PartOutcome> {
  const part = await prisma.scanPart.findUnique({
    where: { scanId_key: { scanId: job.scanId, key: job.partKey } },
    select: { id: true, status: true, attempts: true, scan: { select: { status: true } } },
  });
  if (!part || part.status !== "PENDING" || part.scan.status !== "RUNNING") return "skipped";
  await prisma.scanPart.update({ where: { id: part.id }, data: { attempts: { increment: 1 } } });

  try {
    const creds = await resolveCredentials(job.scanId, job.auth);
    const { resources, warnings } = await runPart(creds, job.partKey);
    const findings = runRules(resources);

    // Only the first run that flips PENDING -> DONE writes its results.
    const wrote = await prisma.$transaction(async (tx) => {
      const { count } = await tx.scanPart.updateMany({ where: { id: part.id, status: "PENDING" }, data: { status: "DONE", error: null } });
      if (count !== 1) return false;
      if (findings.length) await tx.finding.createMany({ data: findings.map((f) => ({ ...f, scanId: job.scanId })) });
      await tx.scan.update({
        where: { id: job.scanId },
        data: { resourceCount: { increment: resources.length }, ...(warnings.length ? { warnings: { push: warnings } } : {}) },
      });
      return true;
    });
    await finalizeIfDone(job.scanId);
    return wrote ? "done" : "skipped";
  } catch (e) {
    const retryable = !(e instanceof AwsAuthError) && part.attempts + 1 < MAX_ATTEMPTS;
    if (retryable) return "retry";
    const reason = e instanceof AwsAuthError || e instanceof RetryableAwsError ? e.message : "unexpected error";
    if (!(e instanceof AwsAuthError) && !(e instanceof RetryableAwsError)) console.error(`[scan-part] ${job.scanId}/${job.partKey}`, e);
    await failPart(job.scanId, part.id, job.partKey, reason);
    return "failed";
  }
}

async function failPart(scanId: string, partId: string, partKey: string, reason: string) {
  const { count } = await prisma.scanPart.updateMany({ where: { id: partId, status: "PENDING" }, data: { status: "FAILED", error: reason } });
  if (count === 1) {
    const label = partKey === "global" ? "S3 and IAM" : `EC2 and RDS in ${partKey.slice("region:".length)}`;
    await prisma.scan.update({ where: { id: scanId }, data: { warnings: { push: `${label}: not scanned (${reason})` } } });
  }
  await finalizeIfDone(scanId);
}

/** When no part is PENDING: score the scan once. FAILED only if every part failed. */
export async function finalizeIfDone(scanId: string): Promise<void> {
  const parts = await prisma.scanPart.groupBy({ by: ["status"], where: { scanId }, _count: { _all: true } });
  const n = (s: string) => parts.find((p) => p.status === s)?._count._all ?? 0;
  if (n("PENDING") > 0) return;

  const findings = await prisma.finding.findMany({ where: { scanId }, select: { severity: true } });
  const allFailed = n("DONE") === 0;
  // Conditional on RUNNING, so two parts finishing together finalize exactly once.
  await prisma.scan.updateMany({
    where: { id: scanId, status: "RUNNING" },
    data: allFailed
      ? { status: "FAILED", completedAt: new Date() }
      : { status: "COMPLETED", completedAt: new Date(), score: computeScore(findings as Parameters<typeof computeScore>[0]) },
  });
}

/** Closes a scan whose parts never reported back (lost job, crashed worker). */
export async function closeIfStale(scanId: string, createdAt: Date): Promise<boolean> {
  if (Date.now() - createdAt.getTime() < SCAN_TIMEOUT_MS) return false;
  const pending = await prisma.scanPart.findMany({ where: { scanId, status: "PENDING" }, select: { id: true, key: true } });
  for (const p of pending) await failPart(scanId, p.id, p.key, "timed out");
  if (pending.length === 0) await finalizeIfDone(scanId);
  return true;
}
