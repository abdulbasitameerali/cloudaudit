import { beforeAll, describe, expect, it } from "vitest";
import { scanAws, type LiveScanOutput } from "@/lib/aws/live-scan";
import { computeScore, runRules, type Finding } from "@/lib/engine";

const creds = { accessKeyId: "testing", secretAccessKey: "testing" };
let out: LiveScanOutput;
let findings: Finding[];

beforeAll(async () => {
  out = await scanAws(creds, "us-east-1");
  findings = runRules(out.resources);
});

const byRule = (id: string) => findings.filter((f) => f.ruleId === id).map((f) => f.resourceId);

describe("live AWS scan against Moto", () => {
  it("reads every service without warnings", () => expect(out.warnings).toEqual([]));

  it("CA-001 flags only the public bucket", () => expect(byRule("CA-001")).toEqual(["arn:aws:s3:::cloudaudit-demo-public"]));
  it("CA-007 flags only the unversioned bucket", () => expect(byRule("CA-007")).toEqual(["arn:aws:s3:::cloudaudit-demo-public"]));
  it("CA-002 SSH open to world", () => expect(byRule("CA-002")).toHaveLength(1));
  it("CA-003 RDP open to world", () => expect(byRule("CA-003")).toEqual(byRule("CA-002")));
  it("CA-004 public RDS", () => expect(byRule("CA-004")).toEqual([expect.stringContaining("cloudaudit-demo-db")]));
  it("CA-005 unencrypted RDS", () => expect(byRule("CA-005")).toEqual([expect.stringContaining("cloudaudit-demo-db")]));
  it("CA-006 unencrypted EBS", () => expect(byRule("CA-006")).toEqual([expect.stringMatching(/^vol-/)]));
  it("CA-008 console user without MFA", () => expect(byRule("CA-008")).toEqual([expect.stringContaining(":user/alice")]));
  it("CA-009 wildcard policy", () => expect(byRule("CA-009")).toEqual([expect.stringContaining(":policy/cloudaudit-demo-god-mode")]));
  it("CA-010 not raised (seed creates no root keys)", () => expect(byRule("CA-010")).toEqual([]));

  it("produces exactly the expected rule set and a score of 0", () => {
    expect([...new Set(findings.map((f) => f.ruleId))].sort()).toEqual(
      ["CA-001", "CA-002", "CA-003", "CA-004", "CA-005", "CA-006", "CA-007", "CA-008", "CA-009"],
    );
    expect(computeScore(findings)).toBe(0);
  });
});

describe("live AWS scan through AssumeRole (Moto)", () => {
  it("assumes the seeded role and finds the same issues with the temporary credentials", async () => {
    const { assumeCustomerRole } = await import("@/lib/aws/assume-role");
    process.env.AWS_ACCESS_KEY_ID ||= "testing"; // CloudAudit's own identity (default provider chain)
    process.env.AWS_SECRET_ACCESS_KEY ||= "testing";
    const temp = await assumeCustomerRole({
      roleArn: "arn:aws:iam::123456789012:role/CloudAuditReadOnly",
      externalId: "moto-external-id",
      userId: "integration-test",
    });
    expect(temp.sessionToken).toBeTruthy();
    const viaRole = runRules((await scanAws(temp, "us-east-1")).resources);
    expect([...new Set(viaRole.map((f) => f.ruleId))].sort()).toEqual([...new Set(findings.map((f) => f.ruleId))].sort());
  });

  it("rejects a malformed role ARN before calling AWS", async () => {
    const { assumeCustomerRole, AssumeRoleError } = await import("@/lib/aws/assume-role");
    await expect(assumeCustomerRole({ roleArn: "arn:aws:iam::bad", externalId: "x", userId: "u" })).rejects.toBeInstanceOf(AssumeRoleError);
  });
});

describe("multi-region scanning (Moto)", () => {
  it("lists enabled regions, including the seeded second region", async () => {
    const { listEnabledRegions } = await import("@/lib/aws/live-scan");
    const regions = await listEnabledRegions(creds);
    expect(regions).toContain("us-east-1");
    expect(regions).toContain("eu-west-1");
  });

  it("finds the SSH-open group forgotten in eu-west-1, and only regional resources there", async () => {
    const { scanRegionPart } = await import("@/lib/aws/live-scan");
    const west = await scanRegionPart(creds, "eu-west-1");
    expect(west.warnings).toEqual([]);
    expect(west.resources.every((r) => r.kind === "firewall" || r.kind === "disk" || r.kind === "database")).toBe(true);
    expect(runRules(west.resources).filter((f) => f.ruleId === "CA-002")).toHaveLength(1);
  });

  it("global part covers S3 and IAM once, regardless of region", async () => {
    const { scanGlobalPart } = await import("@/lib/aws/live-scan");
    const g = await scanGlobalPart(creds);
    const kinds = new Set(g.resources.map((r) => r.kind));
    expect([...kinds].sort()).toEqual(["iam_policy", "iam_user", "storage_bucket"]);
  });
});
