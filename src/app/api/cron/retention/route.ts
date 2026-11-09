import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";

const DAY = 24 * 60 * 60 * 1000;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * GET /api/cron/retention — daily data retention job (see vercel.json):
 * - scans older than SCAN_RETENTION_DAYS (default 365) and their findings
 * - email tokens that expired or were used more than 7 days ago
 */
export const GET = withErrors(async (req: Request) => {
  if (!authorized(req)) throw new ApiError(401, "UNAUTHORIZED", "Unauthorized");
  const days = Number(process.env.SCAN_RETENTION_DAYS) > 0 ? Number(process.env.SCAN_RETENTION_DAYS) : 365;
  const now = Date.now();

  const scans = await prisma.scan.deleteMany({ where: { createdAt: { lt: new Date(now - days * DAY) } } });
  const tokens = await prisma.authToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: new Date(now - 7 * DAY) } }, { usedAt: { lt: new Date(now - 7 * DAY) } }] },
  });
  return NextResponse.json({ ok: true, retentionDays: days, deletedScans: scans.count, deletedTokens: tokens.count });
});
