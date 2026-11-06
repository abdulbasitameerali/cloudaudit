import type { FirewallRule, NormalizedConfig, Resource } from "../types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Accepts a Google Cloud Asset Inventory export (`gcloud asset export` / `search-all-resources`
 * style): an array of assets, or `{ "assets": [...] }`, each with `name`, `assetType`,
 * `resource.data` and optionally `iamPolicy.bindings`.
 */
export function isGcpExport(doc: any): boolean {
  const assets = Array.isArray(doc) ? doc : doc?.assets;
  return Array.isArray(assets) && assets.some((a: any) => typeof a?.assetType === "string");
}

const PUBLIC_MEMBERS = new Set(["allUsers", "allAuthenticatedUsers"]);

function parsePorts(ports: string[] | undefined): [number, number][] {
  if (!ports || ports.length === 0) return [[0, 65535]];
  return ports.map((p) => {
    const [a, b] = String(p).split("-").map(Number);
    return [a, b ?? a];
  });
}

export function normalizeGcp(doc: any): NormalizedConfig {
  const assets: any[] = Array.isArray(doc) ? doc : doc.assets;
  const out: Resource[] = [];

  for (const a of assets) {
    const data = a.resource?.data ?? {};
    const id: string = a.name ?? data.name ?? "unknown";

    switch (a.assetType) {
      case "storage.googleapis.com/Bucket": {
        const bindings: any[] = a.iamPolicy?.bindings ?? data.iamPolicy?.bindings ?? [];
        const isPublic = bindings.some((b) => (b.members ?? []).some((m: string) => PUBLIC_MEMBERS.has(m)));
        out.push({ kind: "storage_bucket", provider: "gcp", id, publicAccess: isPublic, versioning: data.versioning?.enabled === true });
        break;
      }
      case "compute.googleapis.com/Firewall": {
        if (data.disabled || (data.direction ?? "INGRESS") !== "INGRESS") break;
        const ingress: FirewallRule[] = [];
        for (const allow of data.allowed ?? []) {
          for (const [fromPort, toPort] of parsePorts(allow.ports)) {
            ingress.push({ protocol: allow.IPProtocol ?? "all", fromPort, toPort, sources: data.sourceRanges ?? [] });
          }
        }
        out.push({ kind: "firewall", provider: "gcp", id, ingress });
        break;
      }
      case "sqladmin.googleapis.com/Instance": {
        const ip = data.settings?.ipConfiguration ?? {};
        const open = (ip.authorizedNetworks ?? []).some((n: any) => n.value === "0.0.0.0/0");
        // Cloud SQL storage is always encrypted at rest by Google.
        out.push({ kind: "database", provider: "gcp", id, publiclyAccessible: ip.ipv4Enabled !== false && open, storageEncrypted: true });
        break;
      }
      case "compute.googleapis.com/Disk":
        out.push({ kind: "disk", provider: "gcp", id, encrypted: true }); // always encrypted by Google
        break;
    }
  }
  return { provider: "gcp", resources: out };
}
