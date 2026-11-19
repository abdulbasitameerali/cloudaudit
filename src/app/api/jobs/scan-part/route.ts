import { Receiver } from "@upstash/qstash";
import { NextResponse } from "next/server";
import { z } from "zod";
import { appUrl } from "@/lib/server/email";
import { runScanPart } from "@/lib/jobs/scan-jobs";
import { WORKER_PATH } from "@/lib/jobs/queue";
import { PART_KEY_PATTERN } from "@/lib/scanners";

export const runtime = "nodejs";
export const maxDuration = 60;

const jobSchema = z.object({
  scanId: z.string().min(1).max(64),
  partKey: z.string().regex(PART_KEY_PATTERN),
  auth: z.union([z.object({ credentialId: z.string().min(1).max(64) }), z.object({ sealed: z.string().startsWith("v2:").max(4096) })]),
});

/**
 * POST /api/jobs/scan-part — called only by QStash. Not wrapped in withErrors: QStash sends no
 * browser Origin, and authenticity comes from the signature instead (signed over the exact body and URL).
 * 5xx asks QStash to retry; 2xx/4xx are final.
 */
export async function POST(req: Request) {
  const current = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const next = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!current || !next) return NextResponse.json({ error: { code: "NOT_CONFIGURED", message: "Queue not configured" } }, { status: 404 });

  const body = await req.text();
  const signature = req.headers.get("upstash-signature") ?? "";
  const valid = await new Receiver({ currentSigningKey: current, nextSigningKey: next })
    .verify({ signature, body, url: `${appUrl()}${WORKER_PATH}` })
    .catch(() => false);
  if (!valid) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Invalid signature" } }, { status: 401 });

  let job;
  try {
    job = jobSchema.parse(JSON.parse(body));
  } catch {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid job" } }, { status: 400 });
  }

  try {
    const outcome = await runScanPart(job);
    if (outcome === "retry") return NextResponse.json({ outcome }, { status: 503 });
    return NextResponse.json({ outcome });
  } catch (e) {
    console.error("[jobs/scan-part]", e);
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } }, { status: 500 });
  }
}
