/**
 * Live scan of a Linux server over SSH.
 *
 * Safety rules (see SECURITY.md):
 * - Only the fixed, read-only commands in COMMANDS run. Nothing the user types is ever part of a command.
 * - Key authentication only, with a host key the user confirmed (SHA-256 fingerprint). A changed key
 *   aborts before authenticating.
 * - In production the target must resolve to a public address (net-guard.ts).
 * - Timeouts and an output cap keep a slow or hostile server from holding the worker.
 */
import { createHash } from "node:crypto";
import { Client, type ConnectConfig } from "ssh2";
import { z } from "zod";
import type { Host } from "../engine/types";
import { RetryableScanError, ScanAuthError, type LiveScanOutput, type ProviderScanner } from "../scanners/types";
import { BlockedTargetError, resolveTarget } from "./net-guard";

export const sshKeySchema = z.object({
  host: z.string().trim().min(1, "Enter the server's hostname or IP").max(253)
    .regex(/^[A-Za-z0-9.-]+$|^\[?[0-9A-Fa-f:]+\]?$/, "Use a hostname or IP address only"),
  port: z.coerce.number().int().min(1).max(65535).default(22),
  username: z.string().trim().min(1, "Enter the user to log in as").max(32).regex(/^[a-z_][a-z0-9_.-]*\$?$/i, "Not a valid Linux user name"),
  privateKey: z.string().trim().min(100, "Paste the whole private key, including the BEGIN and END lines").max(16_000)
    .refine((k) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(k), "This doesn't look like a private key (BEGIN … PRIVATE KEY)"),
  passphrase: z.string().max(200).optional().transform((v) => v || undefined),
});
export type SshKey = z.infer<typeof sshKeySchema>;

export const CONNECT_TIMEOUT_MS = 10_000;
export const COMMAND_TIMEOUT_MS = 20_000;
export const SCAN_TIMEOUT_MS = 60_000;
export const MAX_OUTPUT = 256 * 1024;

/** The only commands CloudAudit runs. All read-only; stderr is discarded. Exported for the read-only test. */
export const COMMANDS = {
  sshd: "sshd -T 2>/dev/null || cat /etc/ssh/sshd_config 2>/dev/null",
  listen: "ss -tlnH 2>/dev/null || netstat -tln 2>/dev/null",
  firewall: "(ufw status 2>/dev/null; firewall-cmd --state 2>/dev/null) | head -20",
  uid0: "awk -F: '$3==0{print $1}' /etc/passwd",
  shadow: "stat -c %a /etc/shadow 2>/dev/null",
  os: "grep -E '^PRETTY_NAME=' /etc/os-release 2>/dev/null",
  updates: "if command -v apt >/dev/null 2>&1; then apt list --upgradable 2>/dev/null | grep -c -- '-security'; elif command -v dnf >/dev/null 2>&1; then dnf -q updateinfo list --security 2>/dev/null | wc -l; else echo unknown; fi",
} as const;

/** OpenSSH-style fingerprint: "SHA256:" + unpadded base64 of the SHA-256 of the raw host key. */
export const fingerprint = (hostKey: Buffer) => `SHA256:${createHash("sha256").update(hostKey).digest("base64").replace(/=+$/, "")}`;

export class HostKeyMismatchError extends ScanAuthError {}

/** Opens an SSH session. With `expectedFingerprint` null, it reads the host key and aborts before authenticating. */
function connect(key: SshKey, address: string, expectedFingerprint: string | null): Promise<{ client: Client; seen: string }> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let seen = "";
    const config: ConnectConfig = {
      host: address, port: key.port, username: key.username, privateKey: key.privateKey, passphrase: key.passphrase,
      readyTimeout: CONNECT_TIMEOUT_MS, keepaliveInterval: 0, tryKeyboard: false,
      hostVerifier: (hostKey: Buffer) => {
        seen = fingerprint(hostKey);
        return expectedFingerprint !== null && seen === expectedFingerprint;
      },
    };
    client.once("ready", () => resolve({ client, seen }));
    client.once("error", (e: Error & { level?: string; code?: string }) => {
      client.end();
      if (seen && (expectedFingerprint === null || seen !== expectedFingerprint)) {
        return reject(expectedFingerprint === null ? Object.assign(new HostKeyMismatchError("unconfirmed"), { seen }) :
          new HostKeyMismatchError(`The server's host key changed (now ${seen}). If you reinstalled the server, delete this connection and add it again; otherwise someone may be intercepting the connection.`));
      }
      if (e.level === "client-authentication") return reject(new ScanAuthError(`The server rejected the key for user ${key.username}. Add the public key to ~${key.username}/.ssh/authorized_keys.`));
      if (/passphrase|parse|unsupported key/i.test(e.message)) return reject(new ScanAuthError("Can't read the private key (wrong passphrase or unsupported format)"));
      if (e.code === "ECONNREFUSED") return reject(new ScanAuthError(`Connection refused on ${key.host}:${key.port}. Is SSH running and the port open?`));
      reject(new RetryableScanError(`Can't reach ${key.host}:${key.port} (${e.code ?? "timed out"})`));
    });
    try {
      client.connect(config);
    } catch (e) {
      reject(new ScanAuthError(`Can't read the private key (${(e as Error).message})`));
    }
  });
}

function run(client: Client, command: string): Promise<string> {
  return new Promise((resolve) => {
    let out = "";
    const timer = setTimeout(() => resolve(out), COMMAND_TIMEOUT_MS);
    client.exec(command, (err, stream) => {
      if (err) return clearTimeout(timer), resolve("");
      stream.on("data", (d: Buffer) => {
        if (out.length < MAX_OUTPUT) out += d.toString("utf8").slice(0, MAX_OUTPUT - out.length);
        else stream.close();
      });
      stream.stderr.on("data", () => {});
      stream.on("close", () => (clearTimeout(timer), resolve(out)));
    });
  });
}

/* ---- parsing (pure, unit-tested) ---- */

/** First value of each sshd option (sshd uses the first one it sees), ignoring comments and Match blocks. */
export function parseSshd(text: string): { rootLogin?: boolean; passwordAuth?: boolean } {
  if (!text.trim()) return {};
  const opts = new Map<string, string>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [k, ...rest] = line.split(/\s+/);
    const key = k.toLowerCase();
    if (key === "match") break;
    if (!opts.has(key)) opts.set(key, rest.join(" ").toLowerCase());
  }
  // OpenSSH defaults: PermitRootLogin prohibit-password, PasswordAuthentication yes.
  return {
    rootLogin: (opts.get("permitrootlogin") ?? "prohibit-password") === "yes",
    passwordAuth: (opts.get("passwordauthentication") ?? "yes") === "yes",
  };
}

/** TCP ports listening on every interface, from `ss -tlnH` or `netstat -tln`. */
export function parseListening(text: string): number[] | undefined {
  if (!text.trim()) return undefined;
  const ports = new Set<number>();
  for (const line of text.split("\n")) {
    const m = line.match(/(?:^|\s)(0\.0\.0\.0|\*|\[::\]|::|:::?)[:.](\d{1,5})(?=\s)/);
    if (m) ports.add(Number(m[2]));
  }
  return [...ports].sort((a, b) => a - b);
}

/** true/false only when ufw or firewalld says so; undefined when neither answered (e.g. not installed or needs root). */
export function parseFirewall(text: string): boolean | undefined {
  if (/Status:\s*active/i.test(text) || /^running$/m.test(text)) return true;
  if (/Status:\s*inactive/i.test(text) || /^not running$/m.test(text)) return false;
  return undefined;
}

export function toHost(key: SshKey, out: Record<keyof typeof COMMANDS, string>): Host {
  const uid0 = out.uid0.split("\n").map((s) => s.trim()).filter(Boolean);
  const updates = out.updates.trim();
  return {
    kind: "host", provider: "ssh", id: `${key.username}@${key.host}:${key.port}`,
    ...parseSshd(out.sshd),
    publicPorts: parseListening(out.listen),
    firewallActive: parseFirewall(out.firewall),
    extraUid0Users: uid0.length ? uid0.filter((u) => u !== "root") : undefined,
    shadowMode: /^[0-7]{3,4}$/.test(out.shadow.trim()) ? out.shadow.trim() : undefined,
    pendingSecurityUpdates: /^\d+$/.test(updates) ? Number(updates) : undefined,
    os: out.os.match(/PRETTY_NAME="?([^"\n]*)/)?.[1],
  };
}

async function target(key: SshKey): Promise<string> {
  try {
    return await resolveTarget(key.host.replace(/^\[|\]$/g, ""));
  } catch (e) {
    if (e instanceof BlockedTargetError) throw new ScanAuthError(e.message);
    throw e;
  }
}

/** Connects without authenticating and returns the server's host key fingerprint, for the user to confirm. */
export async function readHostFingerprint(key: SshKey): Promise<string> {
  const address = await target(key);
  try {
    const { client } = await connect(key, address, null);
    client.end();
  } catch (e) {
    if (e instanceof HostKeyMismatchError && (e as HostKeyMismatchError & { seen?: string }).seen) return (e as HostKeyMismatchError & { seen: string }).seen;
    throw e;
  }
  throw new ScanAuthError("The server didn't present a host key");
}

/** Scans the server. `hostKeyFingerprint` must be the one the user confirmed. */
export async function scanHost(key: SshKey, hostKeyFingerprint: string): Promise<LiveScanOutput> {
  const address = await target(key);
  const { client } = await connect(key, address, hostKeyFingerprint);
  const deadline = setTimeout(() => client.end(), SCAN_TIMEOUT_MS);
  try {
    const out = {} as Record<keyof typeof COMMANDS, string>;
    for (const [name, cmd] of Object.entries(COMMANDS) as [keyof typeof COMMANDS, string][]) out[name] = await run(client, cmd);
    const host = toHost(key, out);
    const warnings: string[] = [];
    if (host.rootLogin === undefined) warnings.push("SSH settings: could not be read");
    if (host.publicPorts === undefined) warnings.push("Listening ports: could not be read (ss / netstat missing)");
    if (host.firewallActive === undefined) warnings.push("Host firewall: status unknown (ufw/firewalld not installed or needs root)");
    if (host.pendingSecurityUpdates === undefined) warnings.push("Security updates: could not be checked on this distribution");
    return { resources: [host], warnings };
  } finally {
    clearTimeout(deadline);
    client.end();
  }
}

export const sshScanner: ProviderScanner = {
  async planParts(auth) {
    if (!auth.hostKeyFingerprint) throw new ScanAuthError("This connection has no confirmed host key. Delete it and add it again.");
    return ["host"];
  },
  runPart(auth, partKey) {
    if (partKey !== "host") throw new Error(`Unknown SSH scan part "${partKey}"`);
    if (!auth.hostKeyFingerprint) throw new ScanAuthError("This connection has no confirmed host key");
    return scanHost(sshKeySchema.parse(auth.payload), auth.hostKeyFingerprint);
  },
  partLabel: () => "Server checks",
};
