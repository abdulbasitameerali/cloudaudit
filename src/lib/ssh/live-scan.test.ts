import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runRules } from "../engine";
import { COMMANDS, fingerprint, parseFirewall, parseListening, parseSshd, sshKeySchema, toHost } from "./live-scan";
import { isBlockedAddress, resolveTarget } from "./net-guard";

const key = sshKeySchema.parse({
  host: "203.0.113.10", username: "cloudaudit",
  privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${"A".repeat(120)}\n-----END OPENSSH PRIVATE KEY-----`,
});

describe("sshd config parsing", () => {
  it("reads sshd -T output", () => {
    expect(parseSshd("port 22\npermitrootlogin yes\npasswordauthentication no\n")).toEqual({ rootLogin: true, passwordAuth: false });
  });
  it("uses the first value, skips comments and stops at Match blocks", () => {
    const conf = "#PermitRootLogin yes\nPasswordAuthentication no\nPasswordAuthentication yes\nMatch User admin\n  PermitRootLogin yes\n";
    expect(parseSshd(conf)).toEqual({ rootLogin: false, passwordAuth: false });
  });
  it("applies OpenSSH defaults when options are absent", () => {
    expect(parseSshd("Port 22\n")).toEqual({ rootLogin: false, passwordAuth: true });
  });
  it("returns nothing when the config couldn't be read", () => expect(parseSshd("")).toEqual({}));
});

describe("listening ports", () => {
  it("reads ss and netstat, keeps only all-interface listeners", () => {
    const ss = "LISTEN 0 4096 0.0.0.0:22 0.0.0.0:*\nLISTEN 0 511 127.0.0.1:6379 0.0.0.0:*\nLISTEN 0 80 *:3306 *:*\nLISTEN 0 4096 [::]:5432 [::]:*\nLISTEN 0 5 [::1]:631 [::]:*\n";
    expect(parseListening(ss)).toEqual([22, 3306, 5432]);
    const netstat = "Active Internet connections\nProto Recv-Q Send-Q Local Address Foreign Address State\ntcp 0 0 0.0.0.0:27017 0.0.0.0:* LISTEN\ntcp 0 0 :::9200 :::* LISTEN\ntcp 0 0 ::1:631 :::* LISTEN\n";
    expect(parseListening(netstat)).toEqual([9200, 27017]);
  });
  it("is unknown without output", () => expect(parseListening("")).toBeUndefined());
});

describe("firewall status", () => {
  it.each([
    ["Status: active\n", true], ["Status: inactive\n", false], ["running\n", true], ["not running\n", false], ["", undefined],
  ])("%j → %s", (out, want) => expect(parseFirewall(out)).toBe(want));
});

describe("host rules CA-011..CA-017", () => {
  const out = (o: Partial<Record<keyof typeof COMMANDS, string>>) => ({ sshd: "", listen: "", firewall: "", uid0: "", shadow: "", os: "", updates: "", ...o });
  const rules = (o: Partial<Record<keyof typeof COMMANDS, string>>) => runRules([toHost(key, out(o))]).map((f) => f.ruleId);

  it("a badly configured server triggers every rule", () => {
    expect(rules({
      sshd: "permitrootlogin yes\npasswordauthentication yes\n",
      listen: "LISTEN 0 511 0.0.0.0:6379 0.0.0.0:*\nLISTEN 0 4096 0.0.0.0:22 0.0.0.0:*\n",
      firewall: "Status: inactive\n",
      uid0: "root\ntoor\n",
      shadow: "644\n",
      updates: "3\n",
    }).sort()).toEqual(["CA-011", "CA-012", "CA-013", "CA-014", "CA-015", "CA-016", "CA-017"]);
  });

  it("a hardened server triggers none", () => {
    expect(rules({
      sshd: "permitrootlogin no\npasswordauthentication no\n",
      listen: "LISTEN 0 4096 0.0.0.0:22 0.0.0.0:*\nLISTEN 0 511 127.0.0.1:6379 0.0.0.0:*\n",
      firewall: "Status: active\n", uid0: "root\n", shadow: "640\n", updates: "0\n",
    })).toEqual([]);
  });

  it("unknown values never produce findings", () => expect(rules({ updates: "unknown\n" })).toEqual([]));

  it("names the exposed services", () => {
    const [f] = runRules([toHost(key, out({ listen: "LISTEN 0 1 0.0.0.0:27017 0.0.0.0:*\n" }))]);
    expect(f.title).toContain("MongoDB (27017)");
    expect(f.resourceId).toBe("cloudaudit@203.0.113.10:22");
  });
});

describe("SSRF guard", () => {
  it.each(["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.5", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"])(
    "blocks %s", (ip) => expect(isBlockedAddress(ip)).toBe(true));
  it.each(["8.8.8.8", "203.0.113.10", "2001:4860:4860::8888"])("allows %s", (ip) => expect(isBlockedAddress(ip)).toBe(false));

  it("refuses private targets only when enforced (production)", async () => {
    await expect(resolveTarget("127.0.0.1", { enforce: true })).rejects.toThrow(/private, local or reserved/);
    await expect(resolveTarget("127.0.0.1", { enforce: false })).resolves.toBe("127.0.0.1");
    await expect(resolveTarget("localhost", { enforce: true })).rejects.toThrow();
  });
});

describe("SSH connection input", () => {
  it("rejects shell metacharacters in host and user", () => {
    expect(sshKeySchema.safeParse({ ...key, host: "example.com;rm -rf /" }).success).toBe(false);
    expect(sshKeySchema.safeParse({ ...key, username: "a$(id)" }).success).toBe(false);
  });
  it("needs a private key", () => expect(sshKeySchema.safeParse({ ...key, privateKey: "ssh-ed25519 AAAA… public key" }).success).toBe(false));
  it("formats fingerprints like OpenSSH", () => expect(fingerprint(Buffer.from("x"))).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/));
});

describe("SSH scanner is read-only", () => {
  const src = readFileSync(join(__dirname, "live-scan.ts"), "utf8");
  it("runs only the constant COMMANDS", () => {
    // exec is called in exactly one place, with a value from COMMANDS.
    expect(src.match(/\.exec\(/g)).toHaveLength(1);
    expect(src).toMatch(/for \(const \[name, cmd\] of Object\.entries\(COMMANDS\)/);
  });
  it("no command writes, deletes or escalates", () => {
    for (const cmd of Object.values(COMMANDS)) {
      expect(cmd).not.toMatch(/\b(sudo|rm|mv|cp|chmod|chown|tee|dd|kill|reboot|shutdown|install|upgrade|useradd|usermod|systemctl\s+(start|stop|restart|enable|disable))\b|>(?!\/dev\/null|&)/);
      expect(cmd).not.toMatch(/(^|[;&|(]\s*)passwd\b/); // the passwd command, not /etc/passwd
    }
  });
});
