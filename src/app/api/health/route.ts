import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

// Generous on purpose: a cold serverless start plus Neon waking from scale-to-zero can take ~2s,
// and an uptime monitor shouldn't report that as an outage.
const DB_TIMEOUT_MS = 5000;

/** Public liveness check for uptime monitors. No auth, no rate limit, no secrets. */
export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("db timeout")), DB_TIMEOUT_MS);
  });
  let db: "up" | "down" = "up";
  try {
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
  } catch {
    db = "down";
  } finally {
    clearTimeout(timer);
  }
  const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? pkg.version;
  return NextResponse.json(
    { ok: db === "up", db, version },
    { status: db === "up" ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
