import { parse } from "@cdktf/hcl2json";
import type { Firewall, FirewallRule, IamPolicy, NormalizedConfig, PolicyStatement, Resource, StorageBucket } from "../types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Block = Record<string, any>;
type ResourceMap = Record<string, Record<string, Block[]>>;

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const first = (v: Block[] | Block | undefined): Block | undefined => asArray(v)[0];

/** Extract "NAME" from an interpolation like "${aws_s3_bucket.NAME.id}". */
function refName(value: unknown, type: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = value.match(new RegExp(`${type}\\.([A-Za-z0-9_-]+)`));
  return m?.[1];
}

function toStatements(policy: unknown): PolicyStatement[] | null {
  if (typeof policy !== "string") return null;
  let doc: any;
  try {
    doc = JSON.parse(policy);
  } catch {
    return null; // e.g. jsonencode(...) expressions we cannot evaluate statically
  }
  return asArray<any>(doc?.Statement).map((s) => ({
    effect: s.Effect === "Deny" ? "Deny" : "Allow",
    actions: asArray<string>(s.Action),
    resources: asArray<string>(s.Resource),
  }));
}

export async function parseTerraform(source: string, filename = "main.tf"): Promise<NormalizedConfig> {
  const json = (await parse(filename, source)) as { resource?: ResourceMap };
  const res: ResourceMap = json.resource ?? {};
  const each = (type: string) => Object.entries(res[type] ?? {}).map(([name, blocks]) => [name, first(blocks) ?? {}] as const);
  const out: Resource[] = [];

  // --- S3 buckets (inline + split-out resources from AWS provider v4+) ---
  const buckets = new Map<string, StorageBucket>();
  for (const [name, b] of each("aws_s3_bucket")) {
    const acl = b.acl as string | undefined;
    const v = first(b.versioning);
    buckets.set(name, {
      kind: "storage_bucket", provider: "aws", id: `aws_s3_bucket.${name}`,
      publicAccess: acl === "public-read" || acl === "public-read-write" ? true : undefined,
      versioning: v ? v.enabled === true : false,
    });
  }
  for (const [, a] of each("aws_s3_bucket_acl")) {
    const bk = buckets.get(refName(a.bucket, "aws_s3_bucket") ?? "");
    if (bk && (a.acl === "public-read" || a.acl === "public-read-write")) bk.publicAccess = true;
  }
  for (const [, v] of each("aws_s3_bucket_versioning")) {
    const bk = buckets.get(refName(v.bucket, "aws_s3_bucket") ?? "");
    if (bk) bk.versioning = first(v.versioning_configuration)?.status === "Enabled";
  }
  for (const [, p] of each("aws_s3_bucket_public_access_block")) {
    const bk = buckets.get(refName(p.bucket, "aws_s3_bucket") ?? "");
    const allBlocked = p.block_public_acls && p.block_public_policy && p.ignore_public_acls && p.restrict_public_buckets;
    if (bk && allBlocked) bk.publicAccess = false;
  }
  out.push(...buckets.values());

  // --- Security groups ---
  const toRule = (i: Block): FirewallRule => ({
    protocol: String(i.protocol ?? "tcp"),
    fromPort: Number(i.from_port ?? 0),
    toPort: Number(i.to_port ?? 65535),
    sources: [...asArray<string>(i.cidr_blocks), ...asArray<string>(i.ipv6_cidr_blocks)],
  });
  for (const [name, sg] of each("aws_security_group")) {
    const fw: Firewall = { kind: "firewall", provider: "aws", id: `aws_security_group.${name}`, ingress: asArray<Block>(sg.ingress).map(toRule) };
    out.push(fw);
  }
  for (const [name, r] of each("aws_security_group_rule")) {
    if (r.type !== "ingress") continue;
    out.push({ kind: "firewall", provider: "aws", id: `aws_security_group_rule.${name}`, ingress: [toRule(r)] });
  }

  // --- RDS ---
  for (const [name, db] of each("aws_db_instance")) {
    out.push({
      kind: "database", provider: "aws", id: `aws_db_instance.${name}`,
      publiclyAccessible: db.publicly_accessible === true,
      storageEncrypted: db.storage_encrypted === true, // AWS default is false
    });
  }

  // --- EBS ---
  for (const [name, v] of each("aws_ebs_volume")) {
    out.push({ kind: "disk", provider: "aws", id: `aws_ebs_volume.${name}`, encrypted: v.encrypted === true });
  }

  // --- IAM users: Terraform cannot attach MFA, so a console login profile with no
  // MFA enforcement is reported; users without console access are "unknown". ---
  const loginUsers = new Set(each("aws_iam_user_login_profile").map(([, p]) => refName(p.user, "aws_iam_user")));
  for (const [name] of each("aws_iam_user")) {
    out.push({
      kind: "iam_user", provider: "aws", id: `aws_iam_user.${name}`, isRoot: false,
      mfaEnabled: loginUsers.has(name) ? false : undefined,
    });
  }

  // --- IAM policies (literal JSON / heredoc only) ---
  for (const type of ["aws_iam_policy", "aws_iam_role_policy", "aws_iam_user_policy", "aws_iam_group_policy"]) {
    for (const [name, p] of each(type)) {
      const statements = toStatements(p.policy);
      if (statements) out.push({ kind: "iam_policy", provider: "aws", id: `${type}.${name}`, statements } satisfies IamPolicy);
    }
  }

  return { provider: "aws", resources: out };
}
