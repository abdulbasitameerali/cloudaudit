import { isProductionDeploy } from "../server/env";

export interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

/**
 * Base client config. When AWS_ENDPOINT is set (local Moto server), every client is
 * pointed at it. Never set AWS_ENDPOINT in production.
 */
export function clientConfig(credentials: AwsCredentials, region: string) {
  const endpoint = process.env.AWS_ENDPOINT || undefined;
  // Defence in depth: instrumentation.ts already refuses to boot with this combination.
  if (endpoint && isProductionDeploy()) throw new Error("AWS_ENDPOINT must not be set in production");
  return { region, credentials, ...(endpoint ? { endpoint } : {}), maxAttempts: 2 };
}

/** S3 additionally needs path-style URLs against a custom endpoint (no bucket subdomains). */
export function s3Config(credentials: AwsCredentials, region: string) {
  const base = clientConfig(credentials, region);
  // followRegionRedirects: buckets live in many regions; without it, reading a bucket outside the
  // client's region fails with a 301 PermanentRedirect on real AWS.
  return { ...base, followRegionRedirects: true, ...(base.endpoint ? { forcePathStyle: true } : {}) };
}
