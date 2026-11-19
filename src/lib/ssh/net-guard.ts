import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { isProductionDeploy } from "../server/env";

/**
 * SSRF guard for SSH targets. CloudAudit connects to a host the user types in, so in production it
 * must never reach private networks, the cloud metadata service or itself. The host is resolved once
 * and the scan connects to the checked address (not the name), so DNS can't change between check and use.
 */
const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) BLOCKED.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) {
  BLOCKED.addSubnet(net, prefix, "ipv6");
}

export class BlockedTargetError extends Error {}

export function isBlockedAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 0) return true;
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is checked as IPv4.
  const mapped = v === 6 ? /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1] : undefined;
  if (mapped) return BLOCKED.check(mapped, "ipv4");
  return BLOCKED.check(address, v === 4 ? "ipv4" : "ipv6");
}

/** Resolves `host` and returns the address to connect to. Throws BlockedTargetError for private targets in production. */
export async function resolveTarget(host: string, { enforce = isProductionDeploy() } = {}): Promise<string> {
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new BlockedTargetError(`Can't resolve ${host}`);
  }
  if (!addresses.length) throw new BlockedTargetError(`Can't resolve ${host}`);
  // Every address must be public, or a second lookup could pick a private one.
  if (enforce && addresses.some(isBlockedAddress)) {
    throw new BlockedTargetError(`${host} is a private, local or reserved address. CloudAudit can only scan servers reachable from the internet.`);
  }
  return addresses[0];
}
