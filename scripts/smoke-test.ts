// End-to-end smoke test against a running CloudAudit server.
// Usage: npm run smoke            (BASE_URL defaults to http://localhost:3000)
//        BASE_URL=https://... npm run smoke
// Needs Moto seeded (npm run demo:reset) for the live AWS steps, and the server's dev email outbox
// readable here (EMAIL_OUTBOX, default ./.data/outbox.jsonl, which docker-compose mounts).
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SAMPLES = join(import.meta.dirname, "..", "samples");
const OUTBOX = process.env.EMAIL_OUTBOX ?? join(import.meta.dirname, "..", ".data", "outbox.jsonl");
const results: { step: string; ok: boolean; info: string }[] = [];

async function step(name: string, fn: () => Promise<string>) {
  try {
    const info = await fn();
    results.push({ step: name, ok: true, info });
    console.log(`PASS  ${name}${info ? `  (${info})` : ""}`);
  } catch (e) {
    const info = e instanceof Error ? e.message : String(e);
    results.push({ step: name, ok: false, info });
    console.log(`FAIL  ${name}  (${info})`);
  }
}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function call(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  headers.set("origin", BASE); // the API rejects state-changing requests without a same-site Origin
  const res = await fetch(BASE + path, { ...init, headers, redirect: "manual" });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API JSON, checked by the assertions below
  let body: any = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, setCookie: res.headers.get("set-cookie") };
}

/** Live scans run as background jobs: wait until the scan leaves RUNNING. */
async function waitForScan(id: string, cookie: string, timeoutMs = 120_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const r = await call(`/api/scans/${id}`, { cookie });
    if (r.status !== 200) throw new Error(`GET scan ${r.status}`);
    if (r.body.scan.status !== "RUNNING") return r.body.scan;
    if (Date.now() > end) throw new Error(`still RUNNING after ${timeoutMs / 1000}s (${r.body.scan.progress?.finished}/${r.body.scan.progress?.total} parts)`);
    await new Promise((res) => setTimeout(res, 1000));
  }
}

const cookieOf = (setCookie: string | null) => {
  expect(setCookie, "no session cookie set");
  return setCookie.split(";")[0];
};

const json = (data: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

const run = Date.now();
const userA = { email: `smoke-a-${run}@example.com`, password: "smoke-pass-123" };
const userB = { email: `smoke-b-${run}@example.com`, password: "smoke-pass-456" };
let cookieA = "";
let cookieB = "";
const scanIds: string[] = [];

const SAMPLE_EXPECT: Record<string, { provider: string; rules: string[] }> = {
  "aws-misconfigured.tf": { provider: "aws", rules: ["CA-001", "CA-002", "CA-003", "CA-004", "CA-005", "CA-006", "CA-007", "CA-008", "CA-009"] },
  "gcp-misconfigured.json": { provider: "gcp", rules: ["CA-001", "CA-002", "CA-003", "CA-004", "CA-007"] },
  "azure-misconfigured.json": { provider: "azure", rules: ["CA-001", "CA-002", "CA-003", "CA-004", "CA-005", "CA-007"] },
};

console.log(`CloudAudit smoke test against ${BASE}\n`);

await step("Unauthenticated GET /api/scans returns 401", async () => {
  const r = await call("/api/scans");
  expect(r.status === 401, `status ${r.status}`);
  return "";
});

await step("Signup user A", async () => {
  const r = await call("/api/auth/signup", json(userA));
  expect(r.status === 201, `status ${r.status}: ${JSON.stringify(r.body)}`);
  return userA.email;
});

await step("Login user A", async () => {
  const r = await call("/api/auth/login", json(userA));
  expect(r.status === 200, `status ${r.status}: ${JSON.stringify(r.body)}`);
  cookieA = cookieOf(r.setCookie);
  return "";
});

await step("Login with wrong password returns 401", async () => {
  const r = await call("/api/auth/login", json({ ...userA, password: "wrong-password" }));
  expect(r.status === 401, `status ${r.status}`);
  return "";
});

for (const [file, want] of Object.entries(SAMPLE_EXPECT)) {
  await step(`Config scan: ${file}`, async () => {
    const form = new FormData();
    form.append("file", new File([await readFile(join(SAMPLES, file))], file));
    const r = await call("/api/scans/config", { method: "POST", body: form, cookie: cookieA });
    expect(r.status === 201, `status ${r.status}: ${JSON.stringify(r.body)}`);
    const scan = r.body.scan;
    expect(scan.provider === want.provider, `provider ${scan.provider}`);
    scanIds.push(scan.id);
    const detail = await call(`/api/scans/${scan.id}`, { cookie: cookieA });
    const got = new Set<string>(detail.body.scan.findings.map((f: { ruleId: string }) => f.ruleId));
    const missing = want.rules.filter((id) => !got.has(id));
    expect(missing.length === 0, `missing rules ${missing.join(",")}`);
    return `score ${scan.score}, ${scan._count.findings} findings, rules ${[...got].sort().join(",")}`;
  });
}

// Skipped when the server runs with EMAIL_VERIFICATION=off.
const verificationOn = !(await call("/api/auth/me", { cookie: cookieA })).body?.user?.emailVerified;
if (verificationOn) {
  await step("Live scan before email verification returns 403", async () => {
    const r = await call("/api/scans/live", { ...json({ method: "keys", accessKeyId: "testing", secretAccessKey: "testing" }), cookie: cookieA });
    expect(r.status === 403 && r.body?.error?.code === "EMAIL_NOT_VERIFIED", `status ${r.status}: ${JSON.stringify(r.body)}`);
    return "";
  });

  await step("Verify email with the link from the dev outbox", async () => {
    expect(existsSync(OUTBOX), `no outbox at ${OUTBOX} (set EMAIL_OUTBOX or EMAIL_DEV_OUTBOX on the server)`);
    const mail = readFileSync(OUTBOX, "utf8").trim().split("\n").map((l) => JSON.parse(l))
      .reverse().find((m: { to: string; text: string }) => m.to === userA.email && m.text.includes("/verify-email?token="));
    expect(mail, `no verification email for ${userA.email}`);
    const token = new URL(mail.text.match(/https?:\/\/\S+verify-email\S+/)[0]).searchParams.get("token");
    const r = await call("/api/auth/verify-email", json({ token }));
    expect(r.status === 200, `status ${r.status}: ${JSON.stringify(r.body)}`);
    return "";
  });
}

await step("Live AWS scan (access keys, not saved) against Moto", async () => {
  const r = await call("/api/scans/live", { ...json({ method: "keys", accessKeyId: "testing", secretAccessKey: "testing", region: "us-east-1", allRegions: false }), cookie: cookieA });
  expect(r.status === 202, `status ${r.status}: ${JSON.stringify(r.body)}`);
  const scan = await waitForScan(r.body.scan.id, cookieA);
  expect(scan.status === "COMPLETED", `scan status ${scan.status}`);
  expect(scan.findings.length > 0, "no findings (is Moto seeded? run npm run demo:reset)");
  scanIds.push(scan.id);
  const rules = [...new Set<string>(scan.findings.map((f: { ruleId: string }) => f.ruleId))].sort();
  return `score ${scan.score}, ${scan.resourceCount} resources, rules ${rules.join(",")}`;
});

await step("Live AWS scan (IAM role via AssumeRole) against Moto", async () => {
  const setup = await call("/api/connections/aws/setup", { cookie: cookieA });
  if (!setup.body?.enabled) return "skipped: CLOUDAUDIT_AWS_ACCOUNT_ID not set on the server";
  const r = await call("/api/scans/live", {
    ...json({ method: "role", roleArn: "arn:aws:iam::123456789012:role/CloudAuditReadOnly", region: "us-east-1" }), cookie: cookieA,
  });
  expect(r.status === 202, `status ${r.status}: ${JSON.stringify(r.body)}`);
  const scan = await waitForScan(r.body.scan.id, cookieA);
  expect(scan.status === "COMPLETED", `scan status ${scan.status}`);
  scanIds.push(scan.id);
  // All regions by default: the SSH rule fires in eu-west-1 too.
  const sshIds = scan.findings.filter((f: { ruleId: string }) => f.ruleId === "CA-002").length;
  expect(scan.regions.length > 1 && sshIds >= 2, `regions=${scan.regions.length}, SSH findings=${sshIds}`);
  const conns = await call("/api/connections", { cookie: cookieA });
  expect(conns.body.connections.some((c: { type: string }) => c.type === "ROLE"), "role connection not listed");
  return `${scan.regions.length} regions, score ${scan.score}, ${scan.findings.length} findings (${sshIds} SSH-open groups)`;
});

await step("Scan history lists all scans, newest first", async () => {
  const r = await call("/api/scans", { cookie: cookieA });
  expect(r.status === 200, `status ${r.status}`);
  const ids: string[] = r.body.scans.map((s: { id: string }) => s.id);
  expect(r.body.total === scanIds.length, `total ${r.body.total}`);
  expect(scanIds.every((id) => ids.includes(id)), `history has ${ids.length}, expected ${scanIds.length}`);
  expect(ids[0] === scanIds[scanIds.length - 1], "newest scan is not first");
  return `${ids.length} scans`;
});

await step("Scan result returns score and findings", async () => {
  const r = await call(`/api/scans/${scanIds[0]}`, { cookie: cookieA });
  expect(r.status === 200, `status ${r.status}`);
  expect(typeof r.body.scan.score === "number" && r.body.scan.findings.length > 0, "missing score or findings");
  return `${r.body.scan.findings.length} findings`;
});

await step("Signup user B", async () => {
  const r = await call("/api/auth/signup", json(userB));
  expect(r.status === 201, `status ${r.status}: ${JSON.stringify(r.body)}`);
  cookieB = cookieOf(r.setCookie);
  return userB.email;
});

await step("Tenant isolation: user B gets 404 on user A's scans", async () => {
  for (const id of scanIds) {
    const r = await call(`/api/scans/${id}`, { cookie: cookieB });
    expect(r.status === 404, `scan ${id} returned ${r.status}`);
  }
  return `${scanIds.length} scans checked`;
});

await step("Tenant isolation: user B's history is empty", async () => {
  const r = await call("/api/scans", { cookie: cookieB });
  expect(r.status === 200 && r.body.scans.length === 0, `status ${r.status}, ${r.body?.scans?.length} scans`);
  return "";
});

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} steps passed${failed ? `, ${failed} FAILED` : ""}`);
process.exit(failed ? 1 : 0);
