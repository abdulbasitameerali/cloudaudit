import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { consumeToken } from "@/lib/server/tokens";
import { hashPassword, withSession } from "@/lib/server/user-auth";
import { resetPasswordSchema } from "@/lib/validation";
import { clientIp, enforceLimit } from "@/lib/server/rate-limit";

/**
 * POST /api/auth/reset-password { token, password } — sets the new password, signs out every
 * existing session (tokenVersion + 1) and signs this browser in.
 */
export const POST = withErrors(async (req: Request) => {
  await enforceLimit("token:ip", clientIp(req));
  const { token, password } = resetPasswordSchema.parse(await req.json().catch(() => ({})));
  const userId = await consumeToken(token, "RESET_PASSWORD");
  if (!userId) throw new ApiError(400, "INVALID_TOKEN", "This reset link is invalid or has expired. Request a new one.");

  const passwordHash = await hashPassword(password);
  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
      select: { id: true, email: true, tokenVersion: true, emailVerifiedAt: true },
    });
    // Opening the emailed link proves the user controls the address.
    if (!updated.emailVerifiedAt) await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    return updated;
  });
  return withSession(NextResponse.json({ user: { id: user.id, email: user.email } }), user.id, user.tokenVersion);
});
