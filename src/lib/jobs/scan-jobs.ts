/**
 * Live scans as background jobs, for every provider. A scan is split into parts (AWS: "global" for
 * S3 + IAM and "region:<name>" for EC2 + RDS; other providers: see their scanner). Each part runs as its
 * own queue job, so no single request has to scan a whole account within the serverless time limit.
 * Parts are idempotent: a part is written once, so queue retries never duplicate findings. The last
 * part to finish computes the score.
 */
import { prisma } from "../server/prisma";
import { decrypt, encrypt } from "../server/crypto";
import { computeScore, runRules } from "../engine";
import { scannerFor } from "../scanners";
import { RetryableScanError, ScanAuthError, type LiveProvider, type ResolvedAuth } from "../scanners/types";

export const MAX_ATTEMPTS = 3;
/** A scan still RUNNING after this long is closed with whatever parts finished. */
export const SCAN_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * How a worker gets credentials. Never contains plaintext secrets:
 * - credentialId: a saved connection (looked up and decrypted, or its role assumed, by the worker)
 * - sealed: one-off credentials, AES-256-GCM encrypted, so the queue only ever sees ciphertext
 */
export type JobAuth = { credentialId: string } | { sealed: string };

export interface ScanPartJob {
  scanId: string;
  partKey: string;
  auth: JobAuth;
}

export const sealCredentials = (creds: unknown): JobAuth => ({ sealed: encrypt(JSON.stringify(creds)) });

/** AWS part keys for a list of regions. */
export const partKeys = (regions: string[]) => ["global", ...regions.map((r) => `region:${r}`)];

/** Creates the scan and its parts. Returns the jobs to enqueue. */
export async function createLiveScan(params: {
  userId: string; label: string; credentialId: string | null; auth: JobAuth;
  provider?: LiveProvider; keys?: string[]; regions?: string[];
}): Promise<{ scanId: string; jobs: ScanPartJob[] }> {
  const provider = params.provider ?? "aws";
  const keys = params.keys ?? partKeys(params.regions ?? []);
  const scan = await prisma.scan.create({
    data: {
      userId: params.userId, mode: "LIVE", provider, status: "RUNNING", credentialId: params.credentialId,
      fileName: params.label, regions: params.regions ?? [],
      parts: { create: keys.map((key) => ({ key })) },
    },
    select: { id: true },
  });
  return { scanId: scan.id, jobs: keys.map((partKey) => ({ scanId: scan.id, partKey, auth: params.auth })) };
}

async function resolveAuth(scanId: string, auth: JobAuth): Promise<ResolvedAuth> {
  const scan = await prisma.scan.findUnique({ where: { id: scanId }, select: { userId: true } });
  if (!scan) throw new ScanAuthError("Scan not found");
  if ("sealed" in auth) return { userId: scan.userId, type: "ONE_OFF", payload: JSON.parse(decrypt(auth.sealed)) };
  // Scoped through the scan: a job can only use a connection owned by the scan's user.
  const conn = await loadConnection(scan.userId, auth.credentialId);
  if (!conn) throw new ScanAuthError("The connection used for this scan was deleted");
  return conn.auth;
}

/** A saved connection of this user, decrypted for scanning. Null when missing or someone else's. */
export async function loadConnection(userId: string, credentialId: string): Promise<{ provider: LiveProvider; label: string | null; auth: ResolvedAuth } | null> {
  const cred = await prisma.cloudCredential.findFirst({
    where: { id: credentialId, userId },
    select: { provider: true, label: true, type: true, roleArn: true, encryptedPayload: true, hostKeyFingerprint: true, user: { select: { awsExternalId: true } } },
  });
  if (!cred) return null;
  return {
    provider: cred.provider,
    label: cred.label,
    auth: {
      userId, type: cred.type, roleArn: cred.roleArn, externalId: cred.user.awsExternalId, hostKeyFingerprint: cred.hostKeyFingerprint,
      payload: cred.encryptedPayload ? JSON.parse(decrypt(cred.encryptedPayload)) : null,
    },
  };
}

export type PartOutcome = "done" | "skipped" | "failed" | "retry";

/**
 * Runs one part. Returns "retry" when the queue should try again later (transient error and attempts
 * left); every other outcome is final. Safe to call more than once for the same part.
 */
export async function runScanPart(job: ScanPartJob): Promise<PartOutcome> {
  const part = await prisma.scanPart.findUnique({
    where: { scanId_key: { scanId: job.scanId, key: job.partKey } },
    select: { id: true, status: true, attempts: true, scan: { select: { status: true, provider: true } } },
  });
  if (!part || part.status !== "PENDING" || part.scan.status !== "RUNNING") return "skipped";
  await prisma.scanPart.update({ where: { id: part.id }, data: { attempts: { increment: 1 } } });

  try {
    const auth = await resolveAuth(job.scanId, job.auth);
    const { resources, warnings } = await scannerFor(part.scan.provider).runPart(auth, job.partKey);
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
    const retryable = !(e instanceof ScanAuthError) && part.attempts + 1 < MAX_ATTEMPTS;
    if (retryable) return "retry";
    const known = e instanceof ScanAuthError || e instanceof RetryableScanError;
    if (!known) console.error(`[scan-part] ${job.scanId}/${job.partKey}`, e);
    await failPart(job.scanId, part.id, job.partKey, known ? (e as Error).message : "unexpected error");
    return "failed";
  }
}

async function failPart(scanId: string, partId: string, partKey: string, reason: string) {
  const { count } = await prisma.scanPart.updateMany({ where: { id: partId, status: "PENDING" }, data: { status: "FAILED", error: reason } });
  if (count === 1) {
    const scan = await prisma.scan.findUnique({ where: { id: scanId }, select: { provider: true } });
    const label = scan ? scannerFor(scan.provider).partLabel(partKey) : partKey;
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
