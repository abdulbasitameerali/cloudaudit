import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { deleteConnection } from "@/lib/server/connections";
import { scanIdSchema } from "@/lib/validation";

/** DELETE /api/connections/:id — removes a saved role or key set. 404 if it isn't the user's. */
export const DELETE = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const userId = await requireUserId();
  const id = scanIdSchema.parse((await ctx.params).id);
  if (!(await deleteConnection(userId, id))) throw new ApiError(404, "NOT_FOUND", "Connection not found");
  return NextResponse.json({ ok: true });
});
