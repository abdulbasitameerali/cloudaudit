import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const ALLOWED_EXTENSIONS = [".tf", ".json"] as const;

export const configUploadSchema = z.object({
  file: z
    .instanceof(File, { message: "A file is required" })
    .refine((f) => f.size > 0, "File is empty")
    .refine((f) => f.size <= MAX_UPLOAD_BYTES, "File must be 2MB or smaller")
    .refine((f) => ALLOWED_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(ext)), "Only .tf and .json files are supported"),
});

export const scanIdSchema = z.string().min(1).max(64);

const AWS_REGIONS = /^[a-z]{2}(-gov)?-[a-z]+-\d$/;

const region = z.string().trim().regex(AWS_REGIONS, "Invalid AWS region").default("us-east-1");
/** Default: every region enabled in the account. Off: only `region`. */
const allRegions = z.preprocess((v) => (v === undefined ? true : v === true || v === "true" || v === "on"), z.boolean());

/** Recommended: assume a read-only role in the user's account. No secrets are sent or stored. */
const roleScan = z.object({
  method: z.literal("role"),
  allRegions,
  roleArn: z.string().trim().regex(/^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]{1,512}$/, "Enter a role ARN like arn:aws:iam::123456789012:role/CloudAuditReadOnly"),
  region,
});

/** Fallback: long-lived access keys. Used once unless saveKeys is true. */
const keyScan = z.object({
  method: z.literal("keys"),
  accessKeyId: z.string().trim().min(4).max(128).regex(/^[A-Za-z0-9]+$/, "Invalid access key id"),
  secretAccessKey: z.string().trim().min(4).max(128),
  region,
  allRegions,
  saveKeys: z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean()).default(false),
});

/** Old clients sent keys without a "method" field; treat those as a key scan. */
/** Scan a saved Google Cloud, Azure or SSH connection (created with POST /api/connections/<provider>). */
const connectionScan = z.object({ method: z.literal("connection"), credentialId: z.string().min(1).max(64) });

export const liveScanSchema = z.preprocess(
  (v) => (v && typeof v === "object" && !("method" in v) ? { ...v, method: "keys" } : v),
  z.discriminatedUnion("method", [roleScan, keyScan, connectionScan]),
);
export type LiveScanInput = z.infer<typeof liveScanSchema>;

const newPassword = z.string().min(8, "Password must be at least 8 characters").max(128);
export const tokenSchema = z.object({ token: z.string().trim().min(20).max(100) });
export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const resetPasswordSchema = z.object({ token: z.string().trim().min(20).max(100), password: newPassword });
