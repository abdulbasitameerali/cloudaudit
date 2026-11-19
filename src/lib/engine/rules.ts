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

/* ---- Linux servers (SSH scan) ---- */

/** Services that should never listen on every interface of an internet-facing server. */
export const RISKY_PORTS: Record<number, string> = {
  21: "FTP", 23: "Telnet", 2375: "Docker API (no TLS)", 3306: "MySQL", 5432: "PostgreSQL", 5984: "CouchDB",
  6379: "Redis", 9200: "Elasticsearch", 11211: "Memcached", 27017: "MongoDB",
};

export const sshRootLogin: Rule = (r) =>
  r.kind === "host" && r.rootLogin === true
    ? finding(r, "CA-011", "SSH allows root login", "high",
        "PermitRootLogin is yes: attackers can try passwords or keys directly against the most powerful account.",
        "Set PermitRootLogin no in /etc/ssh/sshd_config, log in as a normal user and use sudo, then reload sshd.")
    : null;

export const sshPasswordAuth: Rule = (r) =>
  r.kind === "host" && r.passwordAuth === true
    ? finding(r, "CA-012", "SSH password authentication is enabled", "medium",
        "Passwords can be brute-forced over the internet; SSH keys can't.",
        "Set PasswordAuthentication no (and KbdInteractiveAuthentication no) after confirming key login works, then reload sshd.")
    : null;

export const riskyServiceExposed: Rule = (r) => {
  if (r.kind !== "host") return null;
  const exposed = (r.publicPorts ?? []).filter((p) => p in RISKY_PORTS);
  return exposed.length
    ? finding(r, "CA-013", `${exposed.map((p) => `${RISKY_PORTS[p]} (${p})`).join(", ")} listening on all interfaces`, "high",
        "These services listen on every network interface, so they're reachable from outside unless a firewall blocks them. Databases and caches are a common target.",
        "Bind the service to 127.0.0.1 or a private interface (e.g. bind-address / bind in its config), and block the port in the host and cloud firewalls.")
    : null;
};

export const noHostFirewall: Rule = (r) =>
  r.kind === "host" && r.firewallActive === false
    ? finding(r, "CA-014", "No host firewall is active", "medium",
        "ufw / firewalld is installed but not running, so every listening service is reachable from the network.",
        "Enable it with a default-deny inbound policy and allow only the ports you need (e.g. ufw allow OpenSSH && ufw enable).")
    : null;

export const extraRootAccounts: Rule = (r) =>
  r.kind === "host" && (r.extraUid0Users?.length ?? 0) > 0
    ? finding(r, "CA-015", `Extra accounts with root privileges: ${r.extraUid0Users!.join(", ")}`, "critical",
        "Accounts other than root have UID 0, so they are root. This is a common backdoor.",
        "Investigate who created them, then delete them or give them a normal UID; use sudo for admin access.")
    : null;

export const shadowReadable: Rule = (r) =>
  r.kind === "host" && r.shadowMode !== undefined && (parseInt(r.shadowMode.slice(-1), 8) & 4) === 4
    ? finding(r, "CA-016", "/etc/shadow is readable by every user", "high",
        "Any local user can read the password hashes and crack them offline.",
        "Run chmod 640 /etc/shadow (or 600) and chown root:shadow /etc/shadow.")
    : null;

export const pendingSecurityUpdates: Rule = (r) =>
  r.kind === "host" && (r.pendingSecurityUpdates ?? 0) > 0
    ? finding(r, "CA-017", `${r.pendingSecurityUpdates} security update${r.pendingSecurityUpdates === 1 ? "" : "s"} pending`, "low",
        "Known vulnerabilities have fixes that aren't installed yet.",
        "Install them (apt upgrade / dnf upgrade --security) and turn on unattended security updates.")
    : null;

export const RULES: Rule[] = [
  publicBucket, sshOpen, rdpOpen, publicDatabase, unencryptedDatabase,
  unencryptedDisk, bucketNoVersioning, userWithoutMfa, adminPolicy, rootAccessKeys,
  sshRootLogin, sshPasswordAuth, riskyServiceExposed, noHostFirewall, extraRootAccounts, shadowReadable, pendingSecurityUpdates,
];
