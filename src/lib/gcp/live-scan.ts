/**
 * Live Google Cloud scan with a read-only service-account key (roles/viewer + roles/iam.securityReviewer).
 * Calls only read endpoints of the documented REST APIs. The single POST is `projects.getIamPolicy`,
 * which Google defines as a read (it returns the policy and changes nothing).
 *
 * Responses are reshaped into Cloud Asset Inventory records and passed through `normalizeGcp`, so a
 * live scan and a config scan of the same project produce the same findings.
 */
import { JWT } from "google-auth-library";
import { z } from "zod";
import { normalizeGcp } from "../engine/normalizers/gcp";
import type { Resource } from "../engine/types";
import { RetryableScanError, ScanAuthError, type LiveScanOutput, type ProviderScanner } from "../scanners/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The fields of a downloaded service-account key file that are needed (the rest is dropped before storage). */
export const gcpKeySchema = z.object({
  type: z.literal("service_account", { message: "This is not a service-account key file" }),
  project_id: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, "project_id is not a valid Google Cloud project id"),
  client_email: z.string().email(),
  private_key_id: z.string().max(100).optional(),
  private_key: z.string().includes("PRIVATE KEY", { message: "private_key is missing" }).max(8000),
});
export type GcpKey = z.infer<typeof gcpKeySchema>;

export const GCP_SCOPE = "https://www.googleapis.com/auth/cloud-platform.read-only";
const MAX_PAGES = 20;

/** Fetches JSON from a Google API. Injected in tests. */
export type GcpFetch = (url: string, method?: "GET" | "POST") => Promise<any>;

export class GcpApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function gcpFetcher(key: GcpKey): GcpFetch {
  const client = new JWT({ email: key.client_email, key: key.private_key, scopes: [GCP_SCOPE] });
  return async (url, method = "GET") => {
    let token: string | null | undefined;
    try {
      token = (await client.getAccessToken()).token;
    } catch {
      throw new ScanAuthError("Google rejected the service-account key (deleted or disabled?)");
    }
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
      ...(method === "POST" ? { body: "{}" } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new GcpApiError(res.status, body?.error?.message ?? `HTTP ${res.status}`);
    return body;
  };
}

/** Follows nextPageToken. */
async function listAll(get: GcpFetch, url: string, field: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await get(pageToken ? `${url}${url.includes("?") ? "&" : "?"}pageToken=${encodeURIComponent(pageToken)}` : url);
    out.push(...(page?.[field] ?? []));
    pageToken = page?.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

const enc = encodeURIComponent;
const PUBLIC = new Set(["allUsers", "allAuthenticatedUsers"]);

async function buckets(get: GcpFetch, project: string): Promise<any[]> {
  const list = await listAll(get, `https://storage.googleapis.com/storage/v1/b?project=${enc(project)}`, "items");
  return Promise.all(list.map(async (b) => {
    // Public access prevention "enforced" blocks allUsers bindings, so the bucket can't be public.
    const enforced = b.iamConfiguration?.publicAccessPrevention === "enforced";
    const iam = enforced ? { bindings: [] } : await get(`https://storage.googleapis.com/storage/v1/b/${enc(b.name)}/iam`);
    return { name: `//storage.googleapis.com/${b.name}`, assetType: "storage.googleapis.com/Bucket", resource: { data: b }, iamPolicy: { bindings: iam.bindings ?? [] } };
  }));
}

async function sqlInstances(get: GcpFetch, project: string): Promise<any[]> {
  const list = await listAll(get, `https://sqladmin.googleapis.com/v1/projects/${enc(project)}/instances`, "items");
  return list.map((i) => ({ name: `//sqladmin.googleapis.com/projects/${project}/instances/${i.name}`, assetType: "sqladmin.googleapis.com/Instance", resource: { data: i } }));
}

async function firewalls(get: GcpFetch, project: string): Promise<any[]> {
  const list = await listAll(get, `https://compute.googleapis.com/compute/v1/projects/${enc(project)}/global/firewalls`, "items");
  return list.map((f) => ({ name: `//compute.googleapis.com/projects/${project}/global/firewalls/${f.name}`, assetType: "compute.googleapis.com/Firewall", resource: { data: f } }));
}

async function disks(get: GcpFetch, project: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await get(`https://compute.googleapis.com/compute/v1/projects/${enc(project)}/aggregated/disks${pageToken ? `?pageToken=${enc(pageToken)}` : ""}`);
    for (const [scope, v] of Object.entries<any>(page?.items ?? {})) {
      for (const d of v?.disks ?? []) out.push({ name: `//compute.googleapis.com/projects/${project}/${scope}/disks/${d.name}`, assetType: "compute.googleapis.com/Disk", resource: { data: d } });
    }
    pageToken = page?.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

/**
 * Project IAM: Owner or Editor granted to allUsers / allAuthenticatedUsers gives anyone on the internet
 * full control, reported like an AWS "*" on "*" policy (CA-009).
 */
async function projectIam(get: GcpFetch, project: string): Promise<Resource[]> {
  const policy = await get(`https://cloudresourcemanager.googleapis.com/v1/projects/${enc(project)}:getIamPolicy`, "POST");
  const open = (policy.bindings ?? []).filter((b: any) => ["roles/owner", "roles/editor"].includes(b.role) && (b.members ?? []).some((m: string) => PUBLIC.has(m)));
  if (!open.length) return [];
  return [{ kind: "iam_policy", provider: "gcp", id: `//cloudresourcemanager.googleapis.com/projects/${project}`, statements: [{ effect: "Allow", actions: ["*"], resources: ["*"] }] }];
}

type Task = [label: string, run: () => Promise<Resource[]>];
const assets = (fn: () => Promise<any[]>) => async () => normalizeGcp(await fn()).resources;

/** Runs the service reads side by side; one failing service becomes a warning, the rest still count. */
async function runTasks(tasks: Task[]): Promise<LiveScanOutput> {
  const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  const resources: Resource[] = [];
  const warnings: string[] = [];
  let transient = 0;
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") return void resources.push(...r.value);
    const e = r.reason;
    if (e instanceof ScanAuthError || (e instanceof GcpApiError && e.status === 401)) throw new ScanAuthError("Google rejected the service-account key");
    if (e instanceof GcpApiError && (e.status === 429 || e.status >= 500)) transient++;
    const why = e instanceof GcpApiError
      ? e.status === 403 ? /has not been used|is disabled/i.test(e.message) ? "API not enabled in this project" : "permission denied" : `HTTP ${e.status}`
      : "request failed";
    warnings.push(`${tasks[i][0]}: could not be scanned (${why})`);
  });
  if (transient === tasks.length) throw new RetryableScanError("Google Cloud is throttling or unavailable");
  return { resources, warnings };
}

export async function scanGcpPart(key: GcpKey, partKey: string, get: GcpFetch = gcpFetcher(key)): Promise<LiveScanOutput> {
  const p = key.project_id;
  if (partKey === "global") {
    return runTasks([
      ["Cloud Storage", assets(() => buckets(get, p))],
      ["Cloud SQL", assets(() => sqlInstances(get, p))],
      ["Project IAM", () => projectIam(get, p)],
    ]);
  }
  if (partKey === "compute") {
    return runTasks([
      ["Compute firewalls", assets(() => firewalls(get, p))],
      ["Compute disks", assets(() => disks(get, p))],
    ]);
  }
  throw new Error(`Unknown GCP scan part "${partKey}"`);
}

/** Cheap read that proves the key works and can see the project. */
export async function checkGcpKey(key: GcpKey, get: GcpFetch = gcpFetcher(key)): Promise<void> {
  try {
    await get(`https://cloudresourcemanager.googleapis.com/v1/projects/${enc(key.project_id)}`);
  } catch (e) {
    if (e instanceof ScanAuthError) throw e;
    if (e instanceof GcpApiError && (e.status === 401 || e.status === 403 || e.status === 404)) {
      throw new ScanAuthError(`This key can't read project ${key.project_id}. Grant it the Viewer role on the project.`);
    }
    throw e;
  }
}

export const gcpScanner: ProviderScanner = {
  async planParts(auth) {
    await checkGcpKey(gcpKeySchema.parse(auth.payload));
    return ["global", "compute"];
  },
  runPart: (auth, partKey) => scanGcpPart(gcpKeySchema.parse(auth.payload), partKey),
  partLabel: (k) => (k === "global" ? "Cloud Storage, Cloud SQL and IAM" : "Compute firewalls and disks"),
};
