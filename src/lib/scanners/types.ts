import type { Provider, Resource } from "../engine/types";

/** Every live-scanned provider. `ssh` is a single Linux server reached over SSH. */
export type LiveProvider = Provider | "ssh";

export interface LiveScanOutput {
  resources: Resource[];
  /** Services/resources that could not be read (e.g. access denied). Shown to the user, scan still completes. */
  warnings: string[];
}

/** Credentials or permissions were rejected: retrying won't help, the part fails with this message. */
export class ScanAuthError extends Error {}
/** Throttling or a transient outage: the queue should retry the part later. */
export class RetryableScanError extends Error {}

/**
 * What a worker knows about the connection a part runs with, after decryption.
 * - `payload`: the decrypted secret (AWS keys, GCP key file, Azure secret, SSH key), or null for an AWS role
 * - stored connections also carry their non-secret fields
 */
export interface ResolvedAuth {
  userId: string;
  type: "ONE_OFF" | "ROLE" | "ACCESS_KEY" | "SERVICE_ACCOUNT" | "SERVICE_PRINCIPAL" | "SSH_KEY";
  payload: unknown;
  roleArn?: string | null;
  externalId?: string | null;
  hostKeyFingerprint?: string | null;
}

export interface ProviderScanner {
  /**
   * Checks the connection works (one cheap read-only call) and returns the parts to scan.
   * Throws ScanAuthError with a user-facing message when the provider rejects it.
   * AWS plans its parts in the live-scan route (regions), so it doesn't implement this.
   */
  planParts?(auth: ResolvedAuth): Promise<string[]>;
  /** Scans one part. Throws ScanAuthError / RetryableScanError for the queue to act on. */
  runPart(auth: ResolvedAuth, partKey: string): Promise<LiveScanOutput>;
  /** Human-readable name of a part, used in "not scanned" warnings. */
  partLabel(partKey: string): string;
}
