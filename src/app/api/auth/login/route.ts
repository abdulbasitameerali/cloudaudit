import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { checkPassword, withSession } from "@/lib/server/user-auth";
import { credentialsSchema } from "@/lib/validation";

export const POST = withErrors(async (req: Request) => {
  const { email, password } = credentialsSchema.parse(await req.json().catch(() => ({})));
  const user = await prisma.user.findUnique({ where: { email } });
  // checkPassword runs bcrypt even when the user doesn't exist (no timing difference).
  if (!(await checkPassword(password, user?.passwordHash)) || !user) throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  return withSession(
    NextResponse.json({ user: { id: user.id, email: user.email, emailVerified: user.emailVerifiedAt !== null } }),
    user.id,
    user.tokenVersion,
  );
});
