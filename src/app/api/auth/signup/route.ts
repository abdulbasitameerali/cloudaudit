import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { hashPassword, withSession } from "@/lib/server/user-auth";
import { issueToken } from "@/lib/server/tokens";
import { sendEmail, verificationEmail } from "@/lib/server/email";
import { emailEnabled, emailVerificationRequired } from "@/lib/server/env";
import { credentialsSchema } from "@/lib/validation";
import { clientIp, enforceLimit } from "@/lib/server/rate-limit";

export const POST = withErrors(async (req: Request) => {
  await enforceLimit("signup:ip", clientIp(req));
  const { email, password } = credentialsSchema.parse(await req.json().catch(() => ({})));
  const passwordHash = await hashPassword(password);
  let user;
  try {
    // Simple mode (no email provider): addresses can't be verified, so accounts start verified.
    const emailVerifiedAt = emailEnabled() ? null : new Date();
    user = await prisma.user.create({ data: { email, passwordHash, emailVerifiedAt }, select: { id: true, email: true, tokenVersion: true, emailVerifiedAt: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists");
    throw e;
  }

  // A failed email must not fail signup: the user can resend it from the app.
  if (!user.emailVerifiedAt && emailVerificationRequired()) {
    try {
      await sendEmail(verificationEmail(user.email, await issueToken(user.id, "VERIFY_EMAIL")));
    } catch (e) {
      console.error("[signup] verification email failed", e);
    }
  }

  return withSession(NextResponse.json({ user: { id: user.id, email: user.email, emailVerified: user.emailVerifiedAt !== null || !emailVerificationRequired() } }, { status: 201 }), user.id, user.tokenVersion);
});
