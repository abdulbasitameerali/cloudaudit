import { z } from "zod";

/** True on the live production deployment (Vercel sets VERCEL_ENV; APP_ENV covers other hosts). */
export function isProductionDeploy(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "production" || env.APP_ENV === "production";
}

const schema = z
  .object({
    DATABASE_URL: z.string().url("DATABASE_URL must be a postgres connection URL"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_KEY must be 64 hex characters (32 bytes)"),
    ENCRYPTION_KEY_ID: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/, "ENCRYPTION_KEY_ID must be 1-16 letters, digits, _ or -").optional().or(z.literal("")),
    ENCRYPTION_KEYS_OLD: z.string().regex(/^([A-Za-z0-9_-]{1,16}:[0-9a-fA-F]{64})(,[A-Za-z0-9_-]{1,16}:[0-9a-fA-F]{64})*$/, "ENCRYPTION_KEYS_OLD must look like k1:<64 hex>,k2:<64 hex>").optional().or(z.literal("")),
    AWS_ENDPOINT: z.string().url().optional().or(z.literal("")),
    EMAIL_VERIFICATION: z.enum(["on", "off", ""], "EMAIL_VERIFICATION must be on or off").optional(),
    CLOUDAUDIT_AWS_ACCOUNT_ID: z.string().regex(/^\d{12}$/, "CLOUDAUDIT_AWS_ACCOUNT_ID must be a 12-digit AWS account id").optional().or(z.literal("")),
    CLOUDAUDIT_TEMPLATE_S3_URL: z.string().url().startsWith("https://").optional().or(z.literal("")),
  })
  .passthrough();

/** True when verification and reset emails can be sent (Resend configured), or outside production (dev outbox). */
export function emailEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.RESEND_API_KEY || !isProductionDeploy(env);
}

/**
 * EMAIL_VERIFICATION=on|off: must users confirm their email before live scans and saved connections?
 * Unset = on wherever emails can be sent. Checked on every request, so accounts made while it was off
 * have to verify once it is turned on.
 */
export function emailVerificationRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.EMAIL_VERIFICATION === "off") return false;
  return env.EMAIL_VERIFICATION === "on" || emailEnabled(env);
}

/**
 * Validates server env. Throws one error listing every problem, so a bad deploy fails at boot
 * instead of on the first request. Never includes secret values in the message.
 */
export function assertEnv(env: NodeJS.ProcessEnv = process.env): void {
  const problems: string[] = [];
  const parsed = schema.safeParse(env);
  if (!parsed.success) problems.push(...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));

  if (isProductionDeploy(env) && env.AWS_ENDPOINT) {
    problems.push("AWS_ENDPOINT: must not be set in production (it redirects every AWS call, e.g. to Moto)");
  }
  if (isProductionDeploy(env)) {
    // Links in emails and job callbacks must use a fixed, trusted origin.
    if (!env.APP_URL?.startsWith("https://")) problems.push("APP_URL: must be set to the https:// origin of the app in production");
  }
  // Optional services ("simple mode" runs without them, see RUNBOOK). If one is configured, it must be complete.
  if (env.RESEND_API_KEY && !env.EMAIL_FROM) problems.push("EMAIL_FROM: required when RESEND_API_KEY is set, e.g. \"CloudAudit <noreply@your-domain>\"");
  if (env.EMAIL_VERIFICATION === "on" && !emailEnabled(env)) problems.push("EMAIL_VERIFICATION: on needs RESEND_API_KEY, otherwise nobody can receive the link");
  if (!!env.UPSTASH_REDIS_REST_URL !== !!env.UPSTASH_REDIS_REST_TOKEN) problems.push("UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN: set both or neither");
  const qstash = [env.QSTASH_TOKEN, env.QSTASH_CURRENT_SIGNING_KEY, env.QSTASH_NEXT_SIGNING_KEY].filter(Boolean).length;
  if (qstash !== 0 && qstash !== 3) problems.push("QSTASH_TOKEN / QSTASH_CURRENT_SIGNING_KEY / QSTASH_NEXT_SIGNING_KEY: set all three or none");
  if (env.CRON_SECRET && env.CRON_SECRET.length < 16) problems.push("CRON_SECRET: must be at least 16 characters");
  if (isProductionDeploy(env) && /^0+$/.test(env.ENCRYPTION_KEY ?? "")) {
    problems.push("ENCRYPTION_KEY: the dev placeholder key must not be used in production");
  }

  if (problems.length) throw new Error(`Invalid environment:\n- ${problems.join("\n- ")}`);
}
