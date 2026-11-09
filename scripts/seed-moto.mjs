// Seeds a Moto server with deliberately misconfigured AWS resources for demos and integration tests.
// This script uses WRITE APIs on purpose. It only ever targets AWS_ENDPOINT (Moto) and refuses to run without it.
import { S3Client, CreateBucketCommand, PutBucketAclCommand, PutBucketVersioningCommand, PutPublicAccessBlockCommand } from "@aws-sdk/client-s3";
import { EC2Client, CreateSecurityGroupCommand, AuthorizeSecurityGroupIngressCommand, CreateVolumeCommand } from "@aws-sdk/client-ec2";
import { RDSClient, CreateDBInstanceCommand } from "@aws-sdk/client-rds";
import { IAMClient, CreateUserCommand, CreateLoginProfileCommand, CreatePolicyCommand, AttachUserPolicyCommand, CreateRoleCommand } from "@aws-sdk/client-iam";

const endpoint = process.env.AWS_ENDPOINT;
if (!endpoint || !/^https?:\/\/(localhost|127\.0\.0\.1|moto)(:\d+)?\/?$/.test(endpoint)) {
  console.error(`Refusing to seed: AWS_ENDPOINT must point to a local Moto server (got "${endpoint ?? ""}")`);
  process.exit(1);
}
const region = process.env.AWS_REGION || "us-east-1";
const cfg = { region, endpoint, credentials: { accessKeyId: "testing", secretAccessKey: "testing" } };

const s3 = new S3Client({ ...cfg, forcePathStyle: true });
const ec2 = new EC2Client(cfg);
const rds = new RDSClient(cfg);
const iam = new IAMClient(cfg);

// S3: one public bucket without versioning (CA-001, CA-007) and one locked-down bucket (no findings).
await s3.send(new CreateBucketCommand({ Bucket: "cloudaudit-demo-public", ObjectOwnership: "ObjectWriter" }));
await s3.send(new PutBucketAclCommand({ Bucket: "cloudaudit-demo-public", ACL: "public-read" }));
await s3.send(new CreateBucketCommand({ Bucket: "cloudaudit-demo-private" }));
await s3.send(new PutBucketVersioningCommand({ Bucket: "cloudaudit-demo-private", VersioningConfiguration: { Status: "Enabled" } }));
await s3.send(new PutPublicAccessBlockCommand({
  Bucket: "cloudaudit-demo-private",
  PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true },
}));

// EC2: SSH + RDP open to the world (CA-002, CA-003) and an unencrypted EBS volume (CA-006).
const { GroupId } = await ec2.send(new CreateSecurityGroupCommand({ GroupName: "cloudaudit-demo-web", Description: "Deliberately insecure" }));
await ec2.send(new AuthorizeSecurityGroupIngressCommand({
  GroupId,
  IpPermissions: [22, 3389].map((p) => ({ IpProtocol: "tcp", FromPort: p, ToPort: p, IpRanges: [{ CidrIp: "0.0.0.0/0" }] })),
}));
const vol = await ec2.send(new CreateVolumeCommand({ AvailabilityZone: `${region}a`, Size: 10, Encrypted: false }));

// A second region, so multi-region scans have something to find outside us-east-1 (CA-002).
const ec2West = new EC2Client({ ...cfg, region: "eu-west-1" });
const west = await ec2West.send(new CreateSecurityGroupCommand({ GroupName: "cloudaudit-demo-forgotten", Description: "Forgotten in another region" }));
await ec2West.send(new AuthorizeSecurityGroupIngressCommand({
  GroupId: west.GroupId,
  IpPermissions: [{ IpProtocol: "tcp", FromPort: 22, ToPort: 22, IpRanges: [{ CidrIp: "0.0.0.0/0" }] }],
}));

// RDS: public and unencrypted (CA-004, CA-005).
await rds.send(new CreateDBInstanceCommand({
  DBInstanceIdentifier: "cloudaudit-demo-db",
  DBInstanceClass: "db.t3.micro",
  Engine: "postgres",
  AllocatedStorage: 20,
  MasterUsername: "demo",
  MasterUserPassword: "demo-password-123",
  PubliclyAccessible: true,
  StorageEncrypted: false,
}));

// IAM: console user without MFA (CA-008) with a wildcard admin policy (CA-009).
await iam.send(new CreateUserCommand({ UserName: "alice" }));
await iam.send(new CreateLoginProfileCommand({ UserName: "alice", Password: "Demo-Passw0rd!" }));
const { Policy } = await iam.send(new CreatePolicyCommand({
  PolicyName: "cloudaudit-demo-god-mode",
  PolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] }),
}));
await iam.send(new AttachUserPolicyCommand({ UserName: "alice", PolicyArn: Policy.Arn }));

// The read-only role CloudAudit assumes (what public/cloudaudit-role.yaml creates in a real account).
// Moto doesn't enforce trust policies or ExternalId; this only exercises the AssumeRole code path.
const { Role } = await iam.send(new CreateRoleCommand({
  RoleName: "CloudAuditReadOnly",
  AssumeRolePolicyDocument: JSON.stringify({
    Version: "2012-10-17",
    Statement: [{ Effect: "Allow", Principal: { AWS: "arn:aws:iam::111111111111:root" }, Action: "sts:AssumeRole",
      Condition: { StringEquals: { "sts:ExternalId": "moto-external-id" } } }],
  }),
}));

console.log(`Seeded Moto (role ${Role.Arn}) at ${endpoint}: 2 buckets, SG ${GroupId}, volume ${vol.VolumeId}, RDS cloudaudit-demo-db, user alice, policy ${Policy.Arn}`);
