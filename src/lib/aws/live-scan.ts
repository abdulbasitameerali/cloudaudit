/**
 * Live AWS scanner. READ-ONLY: only List*, Get* and Describe* commands may be imported
 * here (enforced by src/lib/aws/readonly.test.ts).
 */
import {
  S3Client,
  ListBucketsCommand,
  GetBucketAclCommand,
  GetPublicAccessBlockCommand,
  GetBucketPolicyStatusCommand,
  GetBucketVersioningCommand,
} from "@aws-sdk/client-s3";
import { EC2Client, DescribeRegionsCommand, DescribeSecurityGroupsCommand, DescribeVolumesCommand, type DescribeVolumesCommandOutput } from "@aws-sdk/client-ec2";
import { RDSClient, DescribeDBInstancesCommand, type DescribeDBInstancesCommandOutput } from "@aws-sdk/client-rds";
import {
  IAMClient,
  GetAccountSummaryCommand,
  ListUsersCommand,
  ListMFADevicesCommand,
  GetLoginProfileCommand,
  ListPoliciesCommand,
  GetPolicyVersionCommand,
  type ListPoliciesCommandOutput,
} from "@aws-sdk/client-iam";
import type { FirewallRule, PolicyStatement, Resource } from "../engine/types";
import { clientConfig, s3Config, type AwsCredentials } from "./config";

const PUBLIC_GROUPS = [
  "http://acs.amazonaws.com/groups/global/AllUsers",
  "http://acs.amazonaws.com/groups/global/AuthenticatedUsers",
];

export interface LiveScanOutput {
  resources: Resource[];
  /** Services/resources that could not be read (e.g. AccessDenied). Shown to the user, scan still completes. */
  warnings: string[];
}

const errName = (e: unknown) => (e as { name?: string })?.name ?? "Error";

/** Runs fn; returns fallback when AWS answers with one of the "expected absence" error names. */
async function orMissing<T>(fn: () => Promise<T>, missing: string[], fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (missing.includes(errName(e))) return fallback;
    throw e;
  }
}

async function scanS3(creds: AwsCredentials, region: string): Promise<Resource[]> {
  const s3 = new S3Client(s3Config(creds, region));
  const { Buckets = [] } = await s3.send(new ListBucketsCommand({}));
  const out: Resource[] = [];
  for (const b of Buckets) {
    const Bucket = b.Name!;
    const pab = await orMissing(
      async () => (await s3.send(new GetPublicAccessBlockCommand({ Bucket }))).PublicAccessBlockConfiguration,
      ["NoSuchPublicAccessBlockConfiguration"],
      undefined,
    );
    const acl = await s3.send(new GetBucketAclCommand({ Bucket }));
    const aclPublic = (acl.Grants ?? []).some((g) => g.Grantee?.URI && PUBLIC_GROUPS.includes(g.Grantee.URI));
    const policyPublic = await orMissing(
      async () => (await s3.send(new GetBucketPolicyStatusCommand({ Bucket }))).PolicyStatus?.IsPublic === true,
      ["NoSuchBucketPolicy", "NotImplemented"],
      false,
    );
    const versioning = await s3.send(new GetBucketVersioningCommand({ Bucket }));
    out.push({
      kind: "storage_bucket",
      provider: "aws",
      id: `arn:aws:s3:::${Bucket}`,
      publicAccess: (aclPublic && !pab?.IgnorePublicAcls) || (policyPublic && !pab?.RestrictPublicBuckets),
      versioning: versioning.Status === "Enabled",
    });
  }
  return out;
}

async function scanEc2(creds: AwsCredentials, region: string): Promise<Resource[]> {
  const ec2 = new EC2Client(clientConfig(creds, region));
  const out: Resource[] = [];

  let NextToken: string | undefined;
  do {
    const page = await ec2.send(new DescribeSecurityGroupsCommand({ NextToken }));
    for (const sg of page.SecurityGroups ?? []) {
      const ingress: FirewallRule[] = (sg.IpPermissions ?? []).map((p) => ({
        protocol: p.IpProtocol === "-1" ? "all" : (p.IpProtocol ?? "all"),
        fromPort: p.IpProtocol === "-1" ? 0 : (p.FromPort ?? 0),
        toPort: p.IpProtocol === "-1" ? 65535 : (p.ToPort ?? 65535),
        sources: [...(p.IpRanges ?? []).map((r) => r.CidrIp!), ...(p.Ipv6Ranges ?? []).map((r) => r.CidrIpv6!)].filter(Boolean),
      }));
      out.push({ kind: "firewall", provider: "aws", id: sg.GroupId ?? sg.GroupName ?? "unknown-sg", ingress });
    }
    NextToken = page.NextToken;
  } while (NextToken);

  NextToken = undefined;
  do {
    const page: DescribeVolumesCommandOutput = await ec2.send(new DescribeVolumesCommand({ NextToken }));
    for (const v of page.Volumes ?? []) out.push({ kind: "disk", provider: "aws", id: v.VolumeId!, encrypted: v.Encrypted === true });
    NextToken = page.NextToken;
  } while (NextToken);

  return out;
}

async function scanRds(creds: AwsCredentials, region: string): Promise<Resource[]> {
  const rds = new RDSClient(clientConfig(creds, region));
  const out: Resource[] = [];
  let Marker: string | undefined;
  do {
    const page: DescribeDBInstancesCommandOutput = await rds.send(new DescribeDBInstancesCommand({ Marker }));
    for (const db of page.DBInstances ?? []) {
      out.push({
        kind: "database",
        provider: "aws",
        id: db.DBInstanceArn ?? db.DBInstanceIdentifier!,
        publiclyAccessible: db.PubliclyAccessible === true,
        storageEncrypted: db.StorageEncrypted === true,
      });
    }
    Marker = page.Marker;
  } while (Marker);
  return out;
}

async function scanIam(creds: AwsCredentials): Promise<Resource[]> {
  const iam = new IAMClient(clientConfig(creds, "us-east-1")); // IAM is global
  const out: Resource[] = [];

  const summary = await iam.send(new GetAccountSummaryCommand({}));
  out.push({
    kind: "iam_user",
    provider: "aws",
    id: "<root_account>",
    isRoot: true,
    hasActiveAccessKeys: (summary.SummaryMap?.AccountAccessKeysPresent ?? 0) > 0,
  });

  let Marker: string | undefined;
  do {
    const page = await iam.send(new ListUsersCommand({ Marker }));
    for (const u of page.Users ?? []) {
      const UserName = u.UserName!;
      // MFA only matters for users who can sign in to the console (have a password).
      const hasPassword = await orMissing(async () => (await iam.send(new GetLoginProfileCommand({ UserName })), true), ["NoSuchEntityException", "NoSuchEntity"], false);
      const mfa = await iam.send(new ListMFADevicesCommand({ UserName }));
      out.push({
        kind: "iam_user",
        provider: "aws",
        id: u.Arn ?? UserName,
        isRoot: false,
        mfaEnabled: hasPassword ? (mfa.MFADevices ?? []).length > 0 : undefined,
      });
    }
    Marker = page.IsTruncated ? page.Marker : undefined;
  } while (Marker);

  Marker = undefined;
  do {
    const page: ListPoliciesCommandOutput = await iam.send(new ListPoliciesCommand({ Scope: "Local", Marker }));
    for (const p of page.Policies ?? []) {
      const v = await iam.send(new GetPolicyVersionCommand({ PolicyArn: p.Arn!, VersionId: p.DefaultVersionId! }));
      const statements = parsePolicyDocument(v.PolicyVersion?.Document);
      if (statements) out.push({ kind: "iam_policy", provider: "aws", id: p.Arn!, statements });
    }
    Marker = page.IsTruncated ? page.Marker : undefined;
  } while (Marker);

  return out;
}

/** IAM returns policy documents URL-encoded (RFC 3986). */
export function parsePolicyDocument(doc: string | undefined): PolicyStatement[] | null {
  if (!doc) return null;
  let json: { Statement?: unknown };
  try {
    json = JSON.parse(doc.trim().startsWith("{") ? doc : decodeURIComponent(doc));
  } catch {
    return null;
  }
  const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  return arr(json.Statement as Record<string, unknown>[]).map((s) => ({
    effect: s.Effect === "Deny" ? "Deny" : "Allow",
    actions: arr(s.Action as string | string[]),
    resources: arr(s.Resource as string | string[]),
  }));
}

export class AwsAuthError extends Error {}

const AUTH_ERRORS = ["InvalidClientTokenId", "SignatureDoesNotMatch", "InvalidAccessKeyId", "UnrecognizedClientException", "ExpiredToken"];

/** AWS throttling / transient errors: the job queue should retry the part instead of giving up. */
const RETRYABLE = ["ThrottlingException", "Throttling", "RequestLimitExceeded", "TooManyRequestsException", "SlowDown", "ServiceUnavailable", "InternalError", "RequestTimeout", "TimeoutError"];
export class RetryableAwsError extends Error {}

type Task = [label: string, run: () => Promise<Resource[]>];

/**
 * Runs service scans side by side. A service that fails (e.g. AccessDenied) becomes a warning and
 * the rest still count. Rejected credentials fail the whole part; if every service failed only with
 * throttling/transient errors, a RetryableAwsError asks the queue to retry.
 */
async function runTasks(tasks: Task[]): Promise<LiveScanOutput> {
  const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  const resources: Resource[] = [];
  const warnings: string[] = [];
  const failures: string[] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") resources.push(...r.value);
    else {
      const name = errName(r.reason);
      if (AUTH_ERRORS.includes(name)) throw new AwsAuthError("AWS rejected the access keys");
      failures.push(name);
      warnings.push(`${tasks[i][0]}: could not be scanned (${name})`);
    }
  });
  if (failures.length === tasks.length && failures.every((n) => RETRYABLE.includes(n))) {
    throw new RetryableAwsError(`AWS throttled every request (${failures.join(", ")})`);
  }
  return { resources, warnings };
}

/** Account-wide services, scanned once per scan: S3 (all buckets, any region) and IAM. */
export function scanGlobalPart(creds: AwsCredentials): Promise<LiveScanOutput> {
  return runTasks([
    ["S3", () => scanS3(creds, "us-east-1")],
    ["IAM", () => scanIam(creds)],
  ]);
}

/** Regional services, scanned once per region: EC2 security groups and volumes, RDS. */
export function scanRegionPart(creds: AwsCredentials, region: string): Promise<LiveScanOutput> {
  return runTasks([
    [`EC2 (${region})`, () => scanEc2(creds, region)],
    [`RDS (${region})`, () => scanRds(creds, region)],
  ]);
}

/** Regions enabled for the account (opt-in regions that are off are skipped by AWS). */
export async function listEnabledRegions(creds: AwsCredentials): Promise<string[]> {
  const ec2 = new EC2Client(clientConfig(creds, "us-east-1"));
  const { Regions = [] } = await ec2.send(new DescribeRegionsCommand({}));
  return Regions.map((r) => r.RegionName!).filter(Boolean).sort();
}

/** One-shot scan of the global services plus one region, in-process (used by tests and small scans). */
export async function scanAws(creds: AwsCredentials, region: string): Promise<LiveScanOutput> {
  const [global, regional] = await Promise.all([scanGlobalPart(creds), scanRegionPart(creds, region)]);
  const resources = [...global.resources, ...regional.resources];
  const warnings = [...global.warnings, ...regional.warnings];
  if (resources.length === 0 && warnings.length === 4) throw new AwsAuthError("No service could be scanned with these keys");
  return { resources, warnings };
}
