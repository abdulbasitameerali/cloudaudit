import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { MAX_PAGE_SIZE, countScans, listScans, ownsScan } from "@/lib/server/scans";

const querySchema = z.object({
  cursor: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

/** GET /api/scans?cursor=&limit= — the user's scans, newest first, with `nextCursor` for the next page. */
export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId();
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const { cursor, limit } = querySchema.parse(params);
  // An unknown or foreign cursor just starts from the top instead of leaking anything.
  const safeCursor = cursor && (await ownsScan(userId, cursor)) ? cursor : undefined;
  const [{ scans, nextCursor }, total] = await Promise.all([listScans(userId, { cursor: safeCursor, limit }), countScans(userId)]);
  return NextResponse.json({ scans, nextCursor, total });
});
