import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireUserId } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";

/** GET /api/auth/me — the logged-in user's public profile. */
export const GET = withErrors(async () => {
  const userId = await requireUserId();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, createdAt: true } });
  // Valid token for a deleted user: treat as logged out.
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "Please log in");
  return NextResponse.json({ user });
});
