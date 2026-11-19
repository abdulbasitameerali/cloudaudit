/**
 * Live Azure scan with a read-only service principal (the built-in Reader role on each subscription).
 * Uses only GET requests to Azure Resource Manager list endpoints. Their responses already have the
 * ARM template shape ({ type, name, properties }), so they go through `normalizeAzure` and a live scan
 * gives the same findings as a config scan of an exported template.
 */
import { ClientSecretCredential } from "@azure/identity";
import { z } from "zod";
import { normalizeAzure } from "../engine/normalizers/azure";
import type { Resource } from "../engine/types";
import { RetryableScanError, ScanAuthError, type LiveScanOutput, type ProviderScanner } from "../scanners/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const azureKeySchema = z.object({
  tenantId: z.string().trim().regex(GUID, "Tenant ID must be a GUID (the \"tenant\" value from az ad sp create-for-rbac)"),
  clientId: z.string().trim().regex(GUID, "Client ID must be a GUID (the \"appId\" value)"),
  clientSecret: z.string().trim().min(10, "Client secret is too short (the \"password\" value)").max(200),
});
export type AzureKey = z.infer<typeof azureKeySchema>;

const ARM = "https://management.azure.com";
const MAX_PAGES = 20;

/** GET a full ARM URL. Injected in tests. */
export type AzureFetch = (url: string) => Promise<any>;

export class AzureApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function azureFetcher(key: AzureKey): AzureFetch {
  const credential = new ClientSecretCredential(key.tenantId, key.clientId, key.clientSecret);
  return async (url) => {
    let token: string;
    try {
      token = (await credential.getToken(`${ARM}/.default`)).token;
    } catch {
      throw new ScanAuthError("Azure rejected the tenant ID, client ID or secret (expired secret?)");
    }
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new AzureApiError(res.status, body?.error?.code ?? "", body?.error?.message ?? `HTTP ${res.status}`);
    return body;
  };
}

/** Follows nextLink (ARM pagination). Only follows links back to management.azure.com. */
async function listAll(get: AzureFetch, url: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined = url;
  for (let i = 0; next && i < MAX_PAGES; i++) {
    const page = await get(next);
    out.push(...(page?.value ?? []));
    next = typeof page?.nextLink === "string" && page.nextLink.startsWith(`${ARM}/`) ? page.nextLink : undefined;
  }
  return out;
}

const sub = (id: string) => `${ARM}/subscriptions/${encodeURIComponent(id)}`;

async function storageAccounts(get: AzureFetch, s: string): Promise<any[]> {
  const accounts = await listAll(get, `${sub(s)}/providers/Microsoft.Storage/storageAccounts?api-version=2023-05-01`);
  // Versioning lives on the account's blob service (a child resource).
  const blob = await Promise.all(accounts.map((a) =>
    get(`${ARM}${a.id}/blobServices/default?api-version=2023-05-01`)
      .then((b) => ({ type: "Microsoft.Storage/storageAccounts/blobServices", name: `${a.name}/default`, properties: b.properties ?? {} }))
      .catch(() => null)));
  return [...accounts, ...blob.filter(Boolean)];
}

async function sqlServers(get: AzureFetch, s: string): Promise<any[]> {
  const servers = await listAll(get, `${sub(s)}/providers/Microsoft.Sql/servers?api-version=2021-11-01`);
  // "Allow all" firewall rules (0.0.0.0-255.255.255.255) make a server public.
  const rules = await Promise.all(servers.map((sv) =>
    listAll(get, `${ARM}${sv.id}/firewallRules?api-version=2021-11-01`)
      .then((list) => list.map((r) => ({ type: "Microsoft.Sql/servers/firewallRules", name: `${sv.name}/${r.name}`, properties: r.properties ?? {} })))
      .catch(() => [])));
  return [...servers, ...rules.flat()];
}

type Task = [label: string, run: () => Promise<Resource[]>];
const arm = (fn: () => Promise<any[]>) => async () => normalizeAzure({ resources: await fn() }).resources;

async function runTasks(tasks: Task[]): Promise<LiveScanOutput> {
  const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  const resources: Resource[] = [];
  const warnings: string[] = [];
  let transient = 0;
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") return void resources.push(...r.value);
    const e = r.reason;
    if (e instanceof ScanAuthError || (e instanceof AzureApiError && e.status === 401)) throw new ScanAuthError("Azure rejected the service principal");
    if (e instanceof AzureApiError && (e.status === 429 || e.status >= 500)) transient++;
    const why = e instanceof AzureApiError
      ? e.code === "MissingSubscriptionRegistration" ? "not used in this subscription"
        : e.status === 403 ? "permission denied (assign the Reader role)" : `HTTP ${e.status}`
      : "request failed";
    warnings.push(`${tasks[i][0]}: could not be scanned (${why})`);
  });
  if (transient === tasks.length) throw new RetryableScanError("Azure is throttling or unavailable");
  return { resources, warnings };
}

/** One part per subscription: "sub:<subscriptionId>". */
export async function scanAzurePart(key: AzureKey, partKey: string, get: AzureFetch = azureFetcher(key)): Promise<LiveScanOutput> {
  if (!partKey.startsWith("sub:")) throw new Error(`Unknown Azure scan part "${partKey}"`);
  const s = partKey.slice("sub:".length);
  return runTasks([
    ["Storage accounts", arm(() => storageAccounts(get, s))],
    ["Network security groups", arm(() => listAll(get, `${sub(s)}/providers/Microsoft.Network/networkSecurityGroups?api-version=2023-09-01`))],
    ["Azure SQL", arm(() => sqlServers(get, s))],
    ["PostgreSQL flexible servers", arm(() => listAll(get, `${sub(s)}/providers/Microsoft.DBforPostgreSQL/flexibleServers?api-version=2022-12-01`))],
    ["MySQL flexible servers", arm(() => listAll(get, `${sub(s)}/providers/Microsoft.DBforMySQL/flexibleServers?api-version=2021-05-01`))],
  ]);
}

/** Subscriptions the principal can read. Proves the secret works. */
export async function listAzureSubscriptions(key: AzureKey, get: AzureFetch = azureFetcher(key)): Promise<{ id: string; name: string }[]> {
  let subs: any[];
  try {
    subs = await listAll(get, `${ARM}/subscriptions?api-version=2022-12-01`);
  } catch (e) {
    if (e instanceof AzureApiError && (e.status === 401 || e.status === 403)) throw new ScanAuthError("Azure rejected the service principal");
    throw e;
  }
  const enabled = subs.filter((x) => x.state === "Enabled" && GUID.test(x.subscriptionId ?? ""));
  if (!enabled.length) throw new ScanAuthError("This service principal can't see any enabled subscription. Assign it the Reader role on a subscription.");
  return enabled.map((x) => ({ id: String(x.subscriptionId).toLowerCase(), name: x.displayName ?? x.subscriptionId }));
}

export const azureScanner: ProviderScanner = {
  async planParts(auth) {
    const subs = await listAzureSubscriptions(azureKeySchema.parse(auth.payload));
    return subs.slice(0, 25).map((x) => `sub:${x.id}`);
  },
  runPart: (auth, partKey) => scanAzurePart(azureKeySchema.parse(auth.payload), partKey),
  partLabel: (k) => `Subscription ${k.slice("sub:".length)}`,
};
