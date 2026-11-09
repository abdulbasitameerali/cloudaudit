// Background scan jobs against a real Postgres (DATABASE_URL, migrated) and Moto. Skipped without a database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("scan jobs (Postgres + Moto)", () => {
  let prisma: typeof import("@/lib/server/prisma").prisma;
  let jobs: typeof import("@/lib/jobs/scan-jobs");
  let userId: string;

  beforeAll(async () => {
    process.env.ENCRYPTION_KEY ||= "ab".repeat(32);
    ({ prisma } = await import("@/lib/server/prisma"));
    jobs = await import("@/lib/jobs/scan-jobs");
    userId = (await prisma.user.create({ data: { email: `jobs-${Date.now()}@example.test`, passwordHash: "x" } })).id;
  });
  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  });

  const start = (regions: string[]) =>
    jobs.createLiveScan({ userId, label: "test", regions, credentialId: null, auth: jobs.sealCredentials({ accessKeyId: "testing", secretAccessKey: "testing" }) });

  it("runs every part, then scores the scan once", async () => {
    const { scanId, jobs: parts } = await start(["us-east-1", "eu-west-1"]);
    expect(parts.map((p) => p.partKey)).toEqual(["global", "region:us-east-1", "region:eu-west-1"]);
    for (const p of parts) expect(await jobs.runScanPart(p)).toBe("done");
    const scan = await prisma.scan.findUniqueOrThrow({ where: { id: scanId }, include: { findings: true } });
    expect(scan.status).toBe("COMPLETED");
    expect(scan.score).toBe(0);
    expect(scan.completedAt).not.toBeNull();
    expect(scan.findings.filter((f) => f.ruleId === "CA-002")).toHaveLength(2); // us-east-1 + eu-west-1
  });

  it("a redelivered part (queue retry) never duplicates findings", async () => {
    const { scanId, jobs: parts } = await start(["us-east-1"]);
    expect(await jobs.runScanPart(parts[1])).toBe("done");
    const after1 = await prisma.finding.count({ where: { scanId } });
    // Same job delivered twice more, once concurrently.
    const again = await Promise.all([jobs.runScanPart(parts[1]), jobs.runScanPart(parts[1])]);
    expect(again).toEqual(["skipped", "skipped"]);
    expect(await prisma.finding.count({ where: { scanId } })).toBe(after1);
    const resources = (await prisma.scan.findUniqueOrThrow({ where: { id: scanId } })).resourceCount;
    await jobs.runScanPart(parts[0]);
    expect((await prisma.scan.findUniqueOrThrow({ where: { id: scanId } })).status).toBe("COMPLETED");
    expect(resources).toBeGreaterThan(0);
  });

  it("parts racing to finish finalize the scan exactly once", async () => {
    const { scanId, jobs: parts } = await start(["us-east-1", "eu-west-1"]);
    await Promise.all(parts.map((p) => jobs.runScanPart(p)));
    const scan = await prisma.scan.findUniqueOrThrow({ where: { id: scanId }, include: { parts: true } });
    expect(scan.status).toBe("COMPLETED");
    expect(scan.parts.every((p) => p.status === "DONE")).toBe(true);
  });

  it("bad credentials fail the part at once (no retry); all parts failed -> scan FAILED", async () => {
    const { scanId, jobs: parts } = await jobs.createLiveScan({
      // e.g. the user deleted the connection while the scan was queued
      userId, label: "bad", regions: ["us-east-1"], credentialId: null, auth: { credentialId: "does-not-exist" },
    });
    for (const p of parts) expect(await jobs.runScanPart(p)).toBe("failed");
    const scan = await prisma.scan.findUniqueOrThrow({ where: { id: scanId } });
    expect(scan.status).toBe("FAILED");
    expect(scan.warnings.join(" ")).toMatch(/not scanned/);
  });
});
