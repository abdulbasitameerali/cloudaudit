import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runRules } from "../engine";
import { ScanAuthError } from "../scanners/types";
import { AzureApiError, azureKeySchema, listAzureSubscriptions, scanAzurePart, type AzureFetch } from "./live-scan";

const SUB = "11111111-2222-3333-4444-555555555555";
const key = azureKeySchema.parse({ tenantId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", clientId: "99999999-8888-7777-6666-555555555555", clientSecret: "test-secret-value~xyz" });
const A = "https://management.azure.com";
const S = `${A}/subscriptions/${SUB}`;
const acct = `/subscriptions/${SUB}/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts`;
const srv = `/subscriptions/${SUB}/resourceGroups/rg/providers/Microsoft.Sql/servers`;

const RESPONSES: Record<string, unknown> = {
  [`${S}/providers/Microsoft.Storage/storageAccounts?api-version=2023-05-01`]: {
    value: [
      { id: `${acct}/publicdata`, name: "publicdata", type: "Microsoft.Storage/storageAccounts", properties: { allowBlobPublicAccess: true } },
      { id: `${acct}/private`, name: "private", type: "Microsoft.Storage/storageAccounts", properties: { allowBlobPublicAccess: false } },
    ],
  },
  [`${A}${acct}/publicdata/blobServices/default?api-version=2023-05-01`]: { properties: { isVersioningEnabled: false } },
  [`${A}${acct}/private/blobServices/default?api-version=2023-05-01`]: { properties: { isVersioningEnabled: true } },
  [`${S}/providers/Microsoft.Network/networkSecurityGroups?api-version=2023-09-01`]: {
    value: [{ name: "web-nsg", type: "Microsoft.Network/networkSecurityGroups", properties: { securityRules: [
      { name: "rdp", properties: { direction: "Inbound", access: "Allow", protocol: "Tcp", sourceAddressPrefix: "*", destinationPortRange: "3389" } },
      { name: "out", properties: { direction: "Outbound", access: "Allow", protocol: "*", sourceAddressPrefix: "*", destinationPortRange: "22" } },
    ] } }],
    nextLink: `${S}/providers/Microsoft.Network/networkSecurityGroups?api-version=2023-09-01&$skiptoken=2`,
  },
  [`${S}/providers/Microsoft.Network/networkSecurityGroups?api-version=2023-09-01&$skiptoken=2`]: {
    value: [{ name: "ssh-nsg", type: "Microsoft.Network/networkSecurityGroups", properties: { securityRules: [
      { name: "ssh", properties: { direction: "Inbound", access: "Allow", protocol: "Tcp", sourceAddressPrefix: "Internet", destinationPortRange: "22" } },
    ] } }],
  },
  [`${S}/providers/Microsoft.Sql/servers?api-version=2021-11-01`]: {
    value: [{ id: `${srv}/prod-sql`, name: "prod-sql", type: "Microsoft.Sql/servers", properties: { publicNetworkAccess: "Disabled" } }],
  },
  [`${A}${srv}/prod-sql/firewallRules?api-version=2021-11-01`]: {
    value: [{ name: "AllowAll", properties: { startIpAddress: "0.0.0.0", endIpAddress: "255.255.255.255" } }],
  },
  [`${S}/providers/Microsoft.DBforPostgreSQL/flexibleServers?api-version=2022-12-01`]: { value: [] },
  [`${S}/providers/Microsoft.DBforMySQL/flexibleServers?api-version=2021-05-01`]: { value: [] },
};

const fake = (overrides: Record<string, unknown> = {}): AzureFetch => async (url) => {
  const r = url in overrides ? overrides[url] : RESPONSES[url];
  if (r instanceof Error) throw r;
  if (r === undefined) throw new AzureApiError(404, "NotFound", `no fixture for ${url}`);
  return r;
};

const ids = (out: { resources: Parameters<typeof runRules>[0] }) => runRules(out.resources).map((f) => `${f.ruleId} ${f.resourceId}`).sort();

describe("Azure live scan", () => {
  it("finds public storage, open RDP/SSH and an allow-all SQL firewall", async () => {
    const out = await scanAzurePart(key, `sub:${SUB}`, fake());
    expect(out.warnings).toEqual([]);
    expect(ids(out)).toEqual([
      "CA-001 publicdata",
      "CA-002 ssh-nsg",
      "CA-003 web-nsg",
      "CA-004 prod-sql",
      "CA-007 publicdata",
    ]);
  });

  it("an unregistered resource provider becomes a warning", async () => {
    const out = await scanAzurePart(key, `sub:${SUB}`, fake({
      [`${S}/providers/Microsoft.DBforMySQL/flexibleServers?api-version=2021-05-01`]: new AzureApiError(409, "MissingSubscriptionRegistration", "not registered"),
    }));
    expect(out.warnings).toEqual(["MySQL flexible servers: could not be scanned (not used in this subscription)"]);
  });

  it("a rejected principal fails the part", async () => {
    await expect(scanAzurePart(key, `sub:${SUB}`, async () => { throw new AzureApiError(401, "InvalidAuthenticationToken", "x"); }))
      .rejects.toBeInstanceOf(ScanAuthError);
  });

  it("lists only enabled subscriptions and needs at least one", async () => {
    const subs = await listAzureSubscriptions(key, async () => ({ value: [
      { subscriptionId: SUB, displayName: "Pay-As-You-Go", state: "Enabled" },
      { subscriptionId: "22222222-2222-3333-4444-555555555555", displayName: "Old", state: "Disabled" },
    ] }));
    expect(subs).toEqual([{ id: SUB, name: "Pay-As-You-Go" }]);
    await expect(listAzureSubscriptions(key, async () => ({ value: [] }))).rejects.toThrow(/Reader role/);
  });

  it("does not follow nextLink to other hosts", async () => {
    const calls: string[] = [];
    const get: AzureFetch = async (url) => {
      calls.push(url);
      return url.includes("subscriptions?") ? { value: [{ subscriptionId: SUB, state: "Enabled" }], nextLink: "https://evil.example/steal" } : { value: [] };
    };
    await listAzureSubscriptions(key, get);
    expect(calls.every((c) => c.startsWith("https://management.azure.com/"))).toBe(true);
  });

  it("validates GUIDs in the connection form", () => {
    expect(azureKeySchema.safeParse({ tenantId: "x", clientId: "y", clientSecret: "short" }).success).toBe(false);
  });
});

describe("Azure code is read-only", () => {
  it("sends only GET requests", () => {
    const src = readFileSync(join(__dirname, "live-scan.ts"), "utf8");
    expect(src).not.toMatch(/method\s*:/);
    expect(src).not.toMatch(/"(POST|PUT|PATCH|DELETE)"/);
  });
});
