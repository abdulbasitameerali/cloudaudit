import type { ProviderScanner, ResolvedAuth } from "../scanners/types";
import { AssumeRoleError, assumeCustomerRole } from "./assume-role";
import type { AwsCredentials } from "./config";
import { AwsAuthError, scanGlobalPart, scanRegionPart } from "./live-scan";

async function credentialsFor(auth: ResolvedAuth): Promise<AwsCredentials> {
  if (auth.type === "ROLE") {
    if (!auth.roleArn || !auth.externalId) throw new AwsAuthError("Role connection is incomplete");
    try {
      return await assumeCustomerRole({ roleArn: auth.roleArn, externalId: auth.externalId, userId: auth.userId });
    } catch (e) {
      if (e instanceof AssumeRoleError) throw new AwsAuthError(e.message);
      throw e;
    }
  }
  if (!auth.payload) throw new AwsAuthError("Saved keys are missing");
  return auth.payload as AwsCredentials;
}

/** AWS parts: "global" (S3 + IAM) and "region:<name>" (EC2 + RDS). */
export const awsScanner: ProviderScanner = {
  async runPart(auth, partKey) {
    const creds = await credentialsFor(auth);
    if (partKey === "global") return scanGlobalPart(creds);
    if (partKey.startsWith("region:")) return scanRegionPart(creds, partKey.slice("region:".length));
    throw new Error(`Unknown AWS scan part "${partKey}"`);
  },
  partLabel: (k) => (k === "global" ? "S3 and IAM" : `EC2 and RDS in ${k.slice("region:".length)}`),
};
