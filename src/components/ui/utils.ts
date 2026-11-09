import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

type ApiErr = { error?: { message?: string; details?: { path?: string; message: string }[] } } | null;

/** Reads the API's `{ error: { message, details } }` shape. */
export const errMsg = (b: ApiErr, fallback: string) => b?.error?.details?.[0]?.message ?? b?.error?.message ?? fallback;

/** Field-level errors from a 400 VALIDATION_ERROR, keyed by path. */
export function fieldErrors(b: ApiErr): Record<string, string> {
  const out: Record<string, string> = {};
  const d = b?.error?.details;
  if (Array.isArray(d)) for (const i of d) if (i.path && !out[i.path]) out[i.path] = i.message;
  return out;
}
