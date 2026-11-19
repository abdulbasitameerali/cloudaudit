// SSH scanner against a real, deliberately misconfigured sshd (tests/ssh, docker compose service "sshd-test").
// Start it with: docker compose --profile test up -d --build sshd-test
// Skipped when the container's client key isn't there.
import { existsSync, readFileSync } from "node:fs";
import { utils } from "ssh2";
import { afterEach, describe, expect, it } from "vitest";
import { runRules } from "@/lib/engine";
import { ScanAuthError } from "@/lib/scanners/types";
import { HostKeyMismatchError, readHostFingerprint, scanHost, sshKeySchema } from "@/lib/ssh/live-scan";

const KEY_FILE = ".data/ssh-test/id_ed25519";
const available = existsSync(KEY_FILE);

const key = () => sshKeySchema.parse({
  host: process.env.SSH_TEST_HOST ?? "127.0.0.1",
  port: Number(process.env.SSH_TEST_PORT ?? 2222),
  username: "cloudaudit",
  privateKey: readFileSync(KEY_FILE, "utf8"),
});

describe.skipIf(!available)("SSH scan (sshd-test container)", () => {
  const savedEnv = process.env.VERCEL_ENV;
  afterEach(() => {
    if (savedEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = savedEnv;
  });

  it("reads the host key fingerprint without logging in", async () => {
    expect(await readHostFingerprint(key())).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
  });

  it("finds root login, password auth, exposed Redis, a UID-0 backdoor and a readable /etc/shadow", async () => {
    const k = key();
    const out = await scanHost(k, await readHostFingerprint(k));
    expect(out.resources).toHaveLength(1);
    expect(runRules(out.resources).map((f) => f.ruleId).sort()).toEqual(["CA-011", "CA-012", "CA-013", "CA-015", "CA-016"]);
    const [host] = out.resources;
    expect(host).toMatchObject({ kind: "host", id: `cloudaudit@${k.host}:${k.port}`, extraUid0Users: ["toor"], shadowMode: "644" });
    // Alpine has no ufw/firewalld and no apt/dnf: reported as warnings, never as findings.
    expect(out.warnings.join(" ")).toMatch(/firewall/i);
  });

  it("refuses a host key that doesn't match the confirmed one", async () => {
    const wrong = `SHA256:${"A".repeat(43)}`;
    await expect(scanHost(key(), wrong)).rejects.toBeInstanceOf(HostKeyMismatchError);
  });

  it("reports a key the server doesn't accept", async () => {
    const other = utils.generateKeyPairSync("ed25519");
    const k = { ...key(), privateKey: other.private };
    await expect(scanHost(k, await readHostFingerprint(k))).rejects.toThrow(/rejected the key/);
  });

  it("refuses private addresses in production", async () => {
    process.env.VERCEL_ENV = "production";
    await expect(readHostFingerprint(key())).rejects.toBeInstanceOf(ScanAuthError);
    await expect(readHostFingerprint(key())).rejects.toThrow(/private, local or reserved/);
  });
});
