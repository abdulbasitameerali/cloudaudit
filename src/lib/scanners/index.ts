import { awsScanner } from "../aws/scanner";
import { gcpScanner } from "../gcp/live-scan";
import { azureScanner } from "../azure/live-scan";
import { sshScanner } from "../ssh/live-scan";
import type { LiveProvider, ProviderScanner } from "./types";

/** Live scanners by provider. A provider missing here can't be live-scanned. */
const SCANNERS: Partial<Record<LiveProvider, ProviderScanner>> = {
  aws: awsScanner,
  gcp: gcpScanner,
  azure: azureScanner,
  ssh: sshScanner,
};

export function scannerFor(provider: LiveProvider): ProviderScanner {
  const s = SCANNERS[provider];
  if (!s) throw new Error(`No live scanner for provider "${provider}"`);
  return s;
}

/** Part keys a job may carry (checked by the queue worker). */
export const PART_KEY_PATTERN = /^(global|compute|host|region:[a-z0-9-]{3,30}|sub:[0-9a-f-]{36})$/;
