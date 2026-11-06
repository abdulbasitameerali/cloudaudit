import type { Database, FirewallRule, NormalizedConfig, Resource, StorageBucket } from "../types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Accepts an ARM template / "Export template" JSON: `{ resources: [{ type, name, properties }] }`. */
export function isAzureExport(doc: any): boolean {
  return Array.isArray(doc?.resources) && doc.resources.some((r: any) => typeof r?.type === "string" && r.type.startsWith("Microsoft."));
}

/** ARM names are often expressions like "[parameters('x')]" or "acct/default"; keep the first segment. */
const baseName = (name: string) => String(name).split("/")[0];

function portRange(p: string): [number, number] {
  if (p === "*") return [0, 65535];
  const [a, b] = p.split("-").map(Number);
  return [a, b ?? a];
}

export function normalizeAzure(doc: any): NormalizedConfig {
  const all: any[] = [];
  const walk = (list: any[], parent?: any) => {
    for (const r of list ?? []) {
      const full = parent ? { ...r, type: `${parent.type}/${r.type}`, name: `${parent.name}/${r.name}` } : r;
      all.push(full);
      walk(r.resources, full);
    }
  };
  walk(doc.resources);

  const out: Resource[] = [];
  const storage = new Map<string, StorageBucket>();
  const sql = new Map<string, Database>();

  for (const r of all) {
    const p = r.properties ?? {};
    switch (r.type) {
      case "Microsoft.Storage/storageAccounts": {
        const s: StorageBucket = {
          kind: "storage_bucket", provider: "azure", id: r.name,
          publicAccess: p.allowBlobPublicAccess === true ? true : p.allowBlobPublicAccess === false ? false : undefined,
          versioning: false,
        };
        storage.set(baseName(r.name), s);
        out.push(s);
        break;
      }
      case "Microsoft.Network/networkSecurityGroups": {
        const ingress: FirewallRule[] = [];
        for (const rule of p.securityRules ?? []) {
          const rp = rule.properties ?? {};
          if (rp.direction !== "Inbound" || rp.access !== "Allow") continue;
          const sources = [rp.sourceAddressPrefix, ...(rp.sourceAddressPrefixes ?? [])].filter(Boolean);
          const ports = [rp.destinationPortRange, ...(rp.destinationPortRanges ?? [])].filter(Boolean);
          for (const port of ports) {
            const [fromPort, toPort] = portRange(String(port));
            ingress.push({ protocol: rp.protocol === "*" ? "all" : String(rp.protocol ?? "all"), fromPort, toPort, sources });
          }
        }
        out.push({ kind: "firewall", provider: "azure", id: r.name, ingress });
        break;
      }
      case "Microsoft.Sql/servers": {
        const db: Database = { kind: "database", provider: "azure", id: r.name, publiclyAccessible: false, storageEncrypted: true };
        if (p.publicNetworkAccess === "Enabled") db.publiclyAccessible = true;
        sql.set(baseName(r.name), db);
        out.push(db);
        break;
      }
      case "Microsoft.DBforPostgreSQL/flexibleServers":
      case "Microsoft.DBforMySQL/flexibleServers":
        out.push({ kind: "database", provider: "azure", id: r.name, publiclyAccessible: p.network?.publicNetworkAccess === "Enabled", storageEncrypted: true });
        break;
    }
  }

  // Second pass: child resources that modify their parent.
  for (const r of all) {
    const p = r.properties ?? {};
    if (r.type === "Microsoft.Storage/storageAccounts/blobServices") {
      const s = storage.get(baseName(r.name));
      if (s) s.versioning = p.isVersioningEnabled === true;
    }
    if (r.type === "Microsoft.Sql/servers/firewallRules" && p.startIpAddress === "0.0.0.0" && p.endIpAddress === "255.255.255.255") {
      const db = sql.get(baseName(r.name));
      if (db) db.publiclyAccessible = true;
    }
    if (r.type === "Microsoft.Sql/servers/databases/transparentDataEncryption" && p.state === "Disabled") {
      const db = sql.get(baseName(r.name));
      if (db) db.storageEncrypted = false;
    }
  }

  return { provider: "azure", resources: out };
}
