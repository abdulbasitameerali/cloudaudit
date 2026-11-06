import type { Finding, FirewallRule, Resource, Rule, Severity } from "./types";

const WORLD = new Set(["0.0.0.0/0", "::/0", "*", "internet", "any"]);

export function isOpenToWorld(rule: FirewallRule, port: number): boolean {
  const proto = rule.protocol.toLowerCase();
  const protoOk = proto === "tcp" || proto === "all" || proto === "-1" || proto === "*";
  return (
    protoOk &&
    rule.fromPort <= port &&
    rule.toPort >= port &&
    rule.sources.some((s) => WORLD.has(s.toLowerCase()))
  );
}

function finding(
  r: Resource,
  ruleId: string,
  title: string,
  severity: Severity,
  description: string,
  remediation: string,
): Finding {
  return { ruleId, title, severity, resourceId: r.id, provider: r.provider, description, remediation };
}

export const publicBucket: Rule = (r) =>
  r.kind === "storage_bucket" && r.publicAccess === true
    ? finding(r, "CA-001", "Storage bucket is publicly accessible", "critical",
        "Anyone on the internet can list or read objects in this bucket.",
        "Block public access (S3 Block Public Access / GCS uniform access without allUsers / Azure allowBlobPublicAccess=false) and remove public ACLs or bindings.")
    : null;

const portRule = (id: string, port: number, name: string): Rule => (r) =>
  r.kind === "firewall" && r.ingress.some((i) => isOpenToWorld(i, port))
    ? finding(r, id, `${name} port ${port} open to the internet`, "high",
        `An inbound rule allows ${name} (TCP ${port}) from 0.0.0.0/0, exposing the service to brute-force attacks.`,
        `Restrict the source to trusted IP ranges or use a bastion / VPN / session manager instead of exposing port ${port}.`)
    : null;

export const sshOpen = portRule("CA-002", 22, "SSH");
export const rdpOpen = portRule("CA-003", 3389, "RDP");

export const publicDatabase: Rule = (r) =>
  r.kind === "database" && r.publiclyAccessible === true
    ? finding(r, "CA-004", "Database instance is publicly accessible", "critical",
        "The database can be reached from the public internet.",
        "Disable public accessibility and place the database in a private subnet / private network; allow only application hosts.")
    : null;

export const unencryptedDatabase: Rule = (r) =>
  r.kind === "database" && r.storageEncrypted === false
    ? finding(r, "CA-005", "Database storage is not encrypted", "high",
        "Data at rest for this database is stored unencrypted.",
        "Enable storage encryption (RDS storage_encrypted=true / Azure SQL Transparent Data Encryption). For RDS this requires restoring from an encrypted snapshot.")
    : null;

export const unencryptedDisk: Rule = (r) =>
  r.kind === "disk" && r.encrypted === false
    ? finding(r, "CA-006", "Disk volume is not encrypted", "medium",
        "This block storage volume is not encrypted at rest.",
        "Enable encryption on the volume (EBS encrypted=true, or turn on EBS encryption by default for the region).")
    : null;

export const bucketNoVersioning: Rule = (r) =>
  r.kind === "storage_bucket" && r.versioning === false
    ? finding(r, "CA-007", "Storage bucket versioning is disabled", "low",
        "Without versioning, deleted or overwritten objects cannot be recovered (e.g. after ransomware or mistakes).",
        "Enable object versioning on the bucket.")
    : null;

export const userWithoutMfa: Rule = (r) =>
  r.kind === "iam_user" && !r.isRoot && r.mfaEnabled === false
    ? finding(r, "CA-008", "IAM user without MFA", "high",
        "This user can sign in with a password only; a leaked password gives full access.",
        "Require and assign an MFA device for every user with console access.")
    : null;

export const adminPolicy: Rule = (r) =>
  r.kind === "iam_policy" &&
  r.statements.some((s) => s.effect === "Allow" && s.actions.includes("*") && s.resources.includes("*"))
    ? finding(r, "CA-009", 'IAM policy grants "*" on "*"', "critical",
        "This policy grants full administrative access to all resources.",
        "Apply least privilege: list only the specific actions and resource ARNs that are needed.")
    : null;

export const rootAccessKeys: Rule = (r) =>
  r.kind === "iam_user" && r.isRoot && r.hasActiveAccessKeys === true
    ? finding(r, "CA-010", "Root account has access keys", "critical",
        "The root user has active programmatic access keys, which cannot be limited by IAM policies.",
        "Delete the root access keys and use IAM users or roles for programmatic access.")
    : null;

export const RULES: Rule[] = [
  publicBucket, sshOpen, rdpOpen, publicDatabase, unencryptedDatabase,
  unencryptedDisk, bucketNoVersioning, userWithoutMfa, adminPolicy, rootAccessKeys,
];
