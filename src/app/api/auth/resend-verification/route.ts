import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { issueToken } from "@/lib/server/tokens";
import { sendEmail, verificationEmail } from "@/lib/server/email";

/** POST /api/auth/resend-verification — sends a fresh link; older links stop working. */
export const POST = withErrors(async () => {
  const user = await requireUser();
  if (user.emailVerified) return NextResponse.json({ ok: true, alreadyVerified: true });
  await sendEmail(verificationEmail(user.email, await issueToken(user.id, "VERIFY_EMAIL")));
  return NextResponse.json({ ok: true });
});
