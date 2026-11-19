import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runRules } from "../engine";
import { ScanAuthError } from "../scanners/types";
import { GcpApiError, checkGcpKey, gcpKeySchema, scanGcpPart, type GcpFetch } from "./live-scan";

const key = gcpKeySchema.parse({
  type: "service_account", project_id: "demo-project-123", client_email: "cloudaudit@demo-project-123.iam.gserviceaccount.com",
  private_key_id: "abcd1234", private_key: "-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----\n",
});

const RESPONSES: Record<string, unknown> = {
  "https://storage.googleapis.com/storage/v1/b?project=demo-project-123": {
    items: [
      { name: "public-assets", versioning: { enabled: false } },
      { name: "locked", versioning: { enabled: true }, iamConfiguration: { publicAccessPrevention: "enforced" } },
    ],
  },
  "https://storage.googleapis.com/storage/v1/b/public-assets/iam": { bindings: [{ role: "roles/storage.objectViewer", members: ["allUsers"] }] },
  "https://sqladmin.googleapis.com/v1/projects/demo-project-123/instances": {
    items: [{ name: "prod-db", settings: { ipConfiguration: { ipv4Enabled: true, authorizedNetworks: [{ value: "0.0.0.0/0" }] } } }],
  },
  "https://cloudresourcemanager.googleapis.com/v1/projects/demo-project-123:getIamPolicy": {
    bindings: [{ role: "roles/editor", members: ["allAuthenticatedUsers"] }, { role: "roles/owner", members: ["user:me@example.com"] }],
  },
  "https://compute.googleapis.com/compute/v1/projects/demo-project-123/global/firewalls": {
    items: [
      { name: "allow-ssh", direction: "INGRESS", sourceRanges: ["0.0.0.0/0"], allowed: [{ IPProtocol: "tcp", ports: ["22"] }] },
      { name: "egress", direction: "EGRESS", sourceRanges: ["0.0.0.0/0"], allowed: [{ IPProtocol: "tcp", ports: ["3389"] }] },
    ],
    nextPageToken: "p2",
  },
  "https://compute.googleapis.com/compute/v1/projects/demo-project-123/global/firewalls?pageToken=p2": {
    items: [{ name: "allow-rdp", direction: "INGRESS", sourceRanges: ["0.0.0.0/0"], allowed: [{ IPProtocol: "tcp", ports: ["3389"] }] }],
  },
  "https://compute.googleapis.com/compute/v1/projects/demo-project-123/aggregated/disks": {
    items: { "zones/us-central1-a": { disks: [{ name: "boot" }] }, "zones/us-east1-b": { warning: { code: "NO_RESULTS_ON_PAGE" } } },
  },
};

const calls: string[] = [];
const fake = (overrides: Record<string, unknown> = {}): GcpFetch => async (url, method = "GET") => {
  calls.push(`${method} ${url}`);
  const r = url in overrides ? overrides[url] : RESPONSES[url];
  if (r instanceof Error) throw r;
  if (r === undefined) throw new GcpApiError(404, `no fixture for ${url}`);
  return r;
};

const ids = (out: { resources: Parameters<typeof runRules>[0] }) => runRules(out.resources).map((f) => `${f.ruleId} ${f.resourceId}`).sort();

describe("GCP live scan", () => {
  it("global part: public bucket, versioning, public SQL and public project editor", async () => {
    const out = await scanGcpPart(key, "global", fake());
    expect(out.warnings).toEqual([]);
    expect(ids(out)).toEqual([
      "CA-001 //storage.googleapis.com/public-assets",
      "CA-004 //sqladmin.googleapis.com/projects/demo-project-123/instances/prod-db",
      "CA-007 //storage.googleapis.com/public-assets",
      "CA-009 //cloudresourcemanager.googleapis.com/projects/demo-project-123",
    ]);
  });

  it("does not fetch IAM for buckets with public access prevention enforced", async () => {
    calls.length = 0;
    await scanGcpPart(key, "global", fake());
    expect(calls.some((c) => c.includes("/b/locked/iam"))).toBe(false);
  });

  it("compute part: follows pages, ignores egress rules, disks are encrypted by Google", async () => {
    const out = await scanGcpPart(key, "compute", fake());
    expect(ids(out)).toEqual([
      "CA-002 //compute.googleapis.com/projects/demo-project-123/global/firewalls/allow-ssh",
      "CA-003 //compute.googleapis.com/projects/demo-project-123/global/firewalls/allow-rdp",
    ]);
    expect(out.resources.filter((r) => r.kind === "disk")).toHaveLength(1);
  });

  it("a disabled API becomes a warning and the rest still counts", async () => {
    const out = await scanGcpPart(key, "global", fake({
      "https://sqladmin.googleapis.com/v1/projects/demo-project-123/instances": new GcpApiError(403, "Cloud SQL Admin API has not been used in project 1 before or it is disabled."),
    }));
    expect(out.warnings).toEqual(["Cloud SQL: could not be scanned (API not enabled in this project)"]);
    expect(ids(out)).toContain("CA-001 //storage.googleapis.com/public-assets");
  });

  it("a rejected key fails the part", async () => {
    await expect(scanGcpPart(key, "compute", async () => { throw new GcpApiError(401, "invalid"); })).rejects.toBeInstanceOf(ScanAuthError);
  });

  it("checkGcpKey turns 403 into a clear message", async () => {
    await expect(checkGcpKey(key, async () => { throw new GcpApiError(403, "denied"); })).rejects.toThrow(/Viewer role/);
  });

  it("rejects files that aren't service-account keys", () => {
    expect(gcpKeySchema.safeParse({ type: "authorized_user" }).success).toBe(false);
  });
});

describe("GCP code is read-only", () => {
  it("the only POST is projects.getIamPolicy", () => {
    const src = readFileSync(join(__dirname, "live-scan.ts"), "utf8");
    const postCalls = src.split("\n").filter((l) => /,\s*"POST"\)/.test(l));
    expect(postCalls).toHaveLength(1);
    expect(postCalls[0]).toContain(":getIamPolicy");
    // No write verbs or mutating API methods anywhere.
    expect(src).not.toMatch(/"(PUT|PATCH|DELETE)"|:setIamPolicy|\/insert\b|\/delete\b/);
  });
});
