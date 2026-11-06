export type Provider = "aws" | "gcp" | "azure";
export type Severity = "critical" | "high" | "medium" | "low";

interface Base {
  /** Stable identifier, e.g. a Terraform address, GCP asset name or ARM resource name. */
  id: string;
  provider: Provider;
}

export interface StorageBucket extends Base {
  kind: "storage_bucket";
  /** true = public, false = not public, undefined = unknown from this input */
  publicAccess?: boolean;
  versioning?: boolean;
}

export interface FirewallRule {
  protocol: "tcp" | "udp" | "icmp" | "all" | string;
  fromPort: number;
  toPort: number;
  sources: string[];
}

export interface Firewall extends Base {
  kind: "firewall";
  /** Only inbound "allow" rules. */
  ingress: FirewallRule[];
}

export interface Database extends Base {
  kind: "database";
  publiclyAccessible?: boolean;
  storageEncrypted?: boolean;
}

export interface Disk extends Base {
  kind: "disk";
  encrypted?: boolean;
}

export interface IamUser extends Base {
  kind: "iam_user";
  isRoot: boolean;
  mfaEnabled?: boolean;
  hasActiveAccessKeys?: boolean;
}

export interface PolicyStatement {
  effect: "Allow" | "Deny";
  actions: string[];
  resources: string[];
}

export interface IamPolicy extends Base {
  kind: "iam_policy";
  statements: PolicyStatement[];
}

export type Resource = StorageBucket | Firewall | Database | Disk | IamUser | IamPolicy;

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  resourceId: string;
  provider: Provider;
  description: string;
  remediation: string;
}

export type Rule = (r: Resource) => Finding | null;

export interface NormalizedConfig {
  provider: Provider;
  resources: Resource[];
}
