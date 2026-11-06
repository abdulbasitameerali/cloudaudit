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

export const liveScanSchema = z.object({
  accessKeyId: z.string().trim().min(4).max(128).regex(/^[A-Za-z0-9]+$/, "Invalid access key id"),
  secretAccessKey: z.string().trim().min(4).max(128),
  region: z.string().trim().regex(AWS_REGIONS, "Invalid AWS region").default("us-east-1"),
});
