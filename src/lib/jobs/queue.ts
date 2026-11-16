import { after } from "next/server";
import { Client } from "@upstash/qstash";
import { appUrl } from "../server/email";
import { MAX_ATTEMPTS, runScanPart, type ScanPartJob } from "./scan-jobs";

export const WORKER_PATH = "/api/jobs/scan-part";

/**
 * Enqueues scan parts.
 * - With QSTASH_TOKEN (production): each part is an HTTP job QStash delivers to WORKER_PATH, with retries.
 * - Without it (local dev, Docker, simple mode): parts run in this process after the response is sent
 *   (next/server `after`), within the live-scan route's maxDuration. No redelivery if the instance dies;
 *   the scan is then closed as timed out after 15 minutes.
 * Must be called while handling a request.
 */
export async function enqueueScanParts(jobs: ScanPartJob[]): Promise<void> {
  const token = process.env.QSTASH_TOKEN;
  if (token) {
    const client = new Client({ token });
    const url = `${appUrl()}${WORKER_PATH}`;
    // QStash retries a part whose worker answered 5xx; MAX_ATTEMPTS is also enforced in the database.
    await Promise.all(jobs.map((body) => client.publishJSON({ url, body, retries: MAX_ATTEMPTS - 1 })));
    return;
  }
  after(() => runLocally(jobs));
}

/** Dev fallback: a few parts at a time, retrying transient failures with a short backoff. */
async function runLocally(jobs: ScanPartJob[]) {
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      for (let attempt = 1; ; attempt++) {
        const outcome = await runScanPart(job).catch((e) => (console.error("[queue:local]", e), "retry" as const));
        if (outcome !== "retry" || attempt >= MAX_ATTEMPTS) break;
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}
