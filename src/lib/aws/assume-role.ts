/**
 * Gets short-lived credentials for a customer's AWS account by assuming the read-only role they
 * created from `public/cloudaudit-role.yaml`.
 *
 * CloudAudit calls STS with its OWN credentials (the default AWS provider chain, e.g. the
 * AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY env vars of an IAM user allowed only sts:AssumeRole).
 * The only command used here is AssumeRole (enforced by readonly.test.ts).
 */
import { STSClient, AssumeRoleCommand } from "@aws-sdk/client-sts";
import { isProductionDeploy } from "../server/env";
import type { AwsCredentials } from "./config";

/** 15 minutes: the STS minimum, and longer than a single scan needs. */
const SESSION_SECONDS = 900;

export class AssumeRoleError extends Error {}

export const ROLE_ARN_PATTERN = /^arn:aws:iam::(\d{12}):role\/[\w+=,.@/-]{1,512}$/;

/** CloudAudit's own AWS account id, which the customer's role trusts. Role scans are disabled without it. */
export function cloudAuditAccountId(): string | null {
  const id = process.env.CLOUDAUDIT_AWS_ACCOUNT_ID;
  return id && /^\d{12}$/.test(id) ? id : null;
}

export async function assumeCustomerRole(params: { roleArn: string; externalId: string; userId: string }): Promise<AwsCredentials> {
  if (!ROLE_ARN_PATTERN.test(params.roleArn)) throw new AssumeRoleError("Invalid role ARN");

  const endpoint = process.env.AWS_ENDPOINT || undefined;
  if (endpoint && isProductionDeploy()) throw new Error("AWS_ENDPOINT must not be set in production");
  const sts = new STSClient({ region: "us-east-1", maxAttempts: 2, ...(endpoint ? { endpoint } : {}) });

  try {
    const { Credentials } = await sts.send(
      new AssumeRoleCommand({
        RoleArn: params.roleArn,
        ExternalId: params.externalId,
        // Shows up in the customer's CloudTrail, so they can see exactly which CloudAudit user scanned.
        RoleSessionName: `cloudaudit-${params.userId}`.slice(0, 64),
        DurationSeconds: SESSION_SECONDS,
      }),
    );
    if (!Credentials?.AccessKeyId || !Credentials.SecretAccessKey || !Credentials.SessionToken) {
      throw new AssumeRoleError("AWS returned no credentials for this role");
    }
    return { accessKeyId: Credentials.AccessKeyId, secretAccessKey: Credentials.SecretAccessKey, sessionToken: Credentials.SessionToken };
  } catch (e) {
    if (e instanceof AssumeRoleError) throw e;
    const name = (e as { name?: string })?.name ?? "Error";
    if (["AccessDenied", "AccessDeniedException", "InvalidClientTokenId", "MalformedPolicyDocument", "ValidationError", "RegionDisabledException"].includes(name)) {
      throw new AssumeRoleError("CloudAudit could not assume this role. Check the role ARN, its trust policy and the External ID.");
    }
    throw e;
  }
}
