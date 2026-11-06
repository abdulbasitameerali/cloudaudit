import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { getScan } from "@/lib/server/scans";
import { scanIdSchema } from "@/lib/validation";

/** GET /api/scans/:id — 404 (not 403) when the scan belongs to another user, so ids can't be probed. */
export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const userId = await requireUserId();
  const id = scanIdSchema.parse((await ctx.params).id);
  const scan = await getScan(userId, id);
  if (!scan) throw new ApiError(404, "NOT_FOUND", "Scan not found");
  return NextResponse.json({ scan });
});
