import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { listConnections } from "@/lib/server/connections";

/** GET /api/connections — the user's saved AWS roles and key sets (no secrets). */
export const GET = withErrors(async () => {
  const userId = await requireUserId();
  return NextResponse.json({ connections: await listConnections(userId) });
});
