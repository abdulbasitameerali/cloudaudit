import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/server/prisma";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { enforceLimit } from "@/lib/server/rate-limit";
import { SESSION_COOKIE } from "@/lib/server/session";
import { checkPassword } from "@/lib/server/user-auth";

const deleteSchema = z.object({ password: z.string().min(1, "Enter your password to confirm").max(128) });

/**
 * DELETE /api/account { password } — permanently deletes the user and everything linked to them
 * (scans, findings, saved connections and encrypted keys, email tokens) via the schema's cascades.
 */
export const DELETE = withErrors(async (req: Request) => {
  const user = await requireUser();
  await enforceLimit("account-delete:user", user.id);
  const { password } = deleteSchema.parse(await req.json().catch(() => ({})));

  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await checkPassword(password, row?.passwordHash))) {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid input", [{ path: "password", message: "Password is incorrect" }]);
  }

  await prisma.user.delete({ where: { id: user.id } });
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
