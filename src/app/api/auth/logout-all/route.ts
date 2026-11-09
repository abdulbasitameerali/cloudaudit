import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireUserId } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { SESSION_COOKIE } from "@/lib/server/session";

/** POST /api/auth/logout-all — signs the user out on every device. */
export const POST = withErrors(async () => {
  const userId = await requireUserId();
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
