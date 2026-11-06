import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { computeScore, runRules } from "./index";
import { scanConfig, ConfigParseError, type ScanResult } from "./parse";
import * as R from "./rules";
import type { Finding, IamUser } from "./types";

const sample = (f: string) => readFileSync(join(__dirname, "../../../samples", f), "utf8");
const ids = (fs: Finding[], ruleId: string) => fs.filter((f) => f.ruleId === ruleId).map((f) => f.resourceId).sort();

let aws: ScanResult, gcp: ScanResult, azure: ScanResult;
beforeAll(async () => {
  aws = await scanConfig("aws-misconfigured.tf", sample("aws-misconfigured.tf"));
  gcp = await scanConfig("gcp-misconfigured.json", sample("gcp-misconfigured.json"));
  azure = await scanConfig("azure-misconfigured.json", sample("azure-misconfigured.json"));
});

describe("CA-001 public storage bucket", () => {
  it("flags public S3 ACL but not bucket with public access block", () =>
    expect(ids(aws.findings, "CA-001")).toEqual(["aws_s3_bucket.public_assets"]));
  it("flags GCS bucket granted to allUsers", () => expect(ids(gcp.findings, "CA-001")).toHaveLength(1));
  it("flags Azure storage with allowBlobPublicAccess", () => expect(ids(azure.findings, "CA-001")).toEqual(["cloudauditdemo"]));
});

describe("CA-002 SSH open to world", () => {
  it("aws", () => expect(ids(aws.findings, "CA-002")).toEqual(["aws_security_group.web"]));
  it("gcp", () => expect(ids(gcp.findings, "CA-002")).toHaveLength(1));
  it("azure (source *)", () => expect(ids(azure.findings, "CA-002")).toEqual(["vm-nsg"]));
  it("ignores restricted CIDR", () =>
    expect(R.sshOpen({ kind: "firewall", provider: "aws", id: "x", ingress: [{ protocol: "tcp", fromPort: 22, toPort: 22, sources: ["10.0.0.0/8"] }] })).toBeNull());
});

describe("CA-003 RDP open to world", () => {
  it("aws", () => expect(ids(aws.findings, "CA-003")).toEqual(["aws_security_group.web"]));
  it("gcp", () => expect(ids(gcp.findings, "CA-003")).toHaveLength(1));
  it("azure (source Internet)", () => expect(ids(azure.findings, "CA-003")).toEqual(["vm-nsg"]));
});

describe("CA-004 public database", () => {
  it("aws", () => expect(ids(aws.findings, "CA-004")).toEqual(["aws_db_instance.app"]));
  it("gcp", () => expect(ids(gcp.findings, "CA-004")).toHaveLength(1));
  it("azure", () => expect(ids(azure.findings, "CA-004")).toEqual(["cloudaudit-sql"]));
});

describe("CA-005 unencrypted database", () => {
  it("aws", () => expect(ids(aws.findings, "CA-005")).toEqual(["aws_db_instance.app"]));
  it("azure TDE disabled", () => expect(ids(azure.findings, "CA-005")).toEqual(["cloudaudit-sql"]));
  it("gcp is always encrypted", () => expect(ids(gcp.findings, "CA-005")).toEqual([]));
});

describe("CA-006 unencrypted disk", () => {
  it("aws EBS defaults to unencrypted", () => expect(ids(aws.findings, "CA-006")).toEqual(["aws_ebs_volume.data"]));
});

describe("CA-007 bucket without versioning", () => {
  it("aws: flags only the bucket without versioning", () => expect(ids(aws.findings, "CA-007")).toEqual(["aws_s3_bucket.public_assets"]));
  it("gcp", () => expect(ids(gcp.findings, "CA-007")).toHaveLength(1));
  it("azure", () => expect(ids(azure.findings, "CA-007")).toEqual(["cloudauditdemo"]));
});

describe("CA-008 IAM user without MFA", () => {
  it("aws console user", () => expect(ids(aws.findings, "CA-008")).toEqual(["aws_iam_user.alice"]));
});

describe("CA-009 admin policy", () => {
  it("aws heredoc policy", () => expect(ids(aws.findings, "CA-009")).toEqual(["aws_iam_policy.god_mode"]));
  it("ignores scoped policy", () =>
    expect(R.adminPolicy({ kind: "iam_policy", provider: "aws", id: "p", statements: [{ effect: "Allow", actions: ["s3:GetObject"], resources: ["*"] }] })).toBeNull());
});

describe("CA-010 root access keys", () => {
  // Not expressible in Terraform/ARM/GCP exports; comes from the AWS credential report (live scan, Week 7).
  const root: IamUser = { kind: "iam_user", provider: "aws", id: "<root_account>", isRoot: true, hasActiveAccessKeys: true };
  it("flags root with keys", () => expect(R.rootAccessKeys(root)?.severity).toBe("critical"));
  it("ignores root without keys", () => expect(R.rootAccessKeys({ ...root, hasActiveAccessKeys: false })).toBeNull());
  it("root is not reported for MFA rule", () => expect(runRules([root]).map((f) => f.ruleId)).toEqual(["CA-010"]));
});

describe("scoring and parsing", () => {
  it("score is 100 with no findings and floors at 0", () => {
    expect(computeScore([])).toBe(100);
    expect(aws.score).toBe(0);
  });
  it("score uses severity weights", () => {
    const f = R.bucketNoVersioning({ kind: "storage_bucket", provider: "aws", id: "b", versioning: false })!;
    expect(computeScore([f])).toBe(97);
  });
  it("detects providers", () => {
    expect([aws.provider, gcp.provider, azure.provider]).toEqual(["aws", "gcp", "azure"]);
  });
  it("rejects unknown JSON", async () => {
    await expect(scanConfig("x.json", '{"foo":1}')).rejects.toBeInstanceOf(ConfigParseError);
  });
});
