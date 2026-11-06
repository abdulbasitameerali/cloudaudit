import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { listScans } from "@/lib/server/scans";

/** GET /api/scans — the logged-in user's scans, newest first. */
export const GET = withErrors(async () => {
  const userId = await requireUserId();
  return NextResponse.json({ scans: await listScans(userId) });
});
