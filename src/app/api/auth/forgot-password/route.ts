import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { issueToken } from "@/lib/server/tokens";
import { passwordResetEmail, sendEmail } from "@/lib/server/email";
import { emailEnabled } from "@/lib/server/env";
import { forgotPasswordSchema } from "@/lib/validation";
import { clientIp, enforceLimit } from "@/lib/server/rate-limit";

/**
 * POST /api/auth/forgot-password { email } — always gives the same answer, so it can't be used
 * to find out which emails have accounts.
 */
export const POST = withErrors(async (req: Request) => {
  // Simple mode: no email provider, so there's no way to deliver a reset link. Same answer for every email.
  if (!emailEnabled()) throw new ApiError(503, "EMAIL_DISABLED", "Password reset by email isn't available on this server yet.");
  await enforceLimit("forgot:ip", clientIp(req));
  const { email } = forgotPasswordSchema.parse(await req.json().catch(() => ({})));
  // Applied whether or not the account exists, so the 429 reveals nothing.
  await enforceLimit("forgot:email", email);
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (user) {
    try {
      await sendEmail(passwordResetEmail(user.email, await issueToken(user.id, "RESET_PASSWORD")));
    } catch (e) {
      console.error("[forgot-password] email failed", e);
    }
  }
  return NextResponse.json({ ok: true, message: "If an account exists for that email, a reset link is on its way." });
});
