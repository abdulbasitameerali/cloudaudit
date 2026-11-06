import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { SESSION_COOKIE, cookieOptions, signSession } from "@/lib/server/session";
import { credentialsSchema } from "@/lib/validation";

export const POST = withErrors(async (req: Request) => {
  const { email, password } = credentialsSchema.parse(await req.json().catch(() => ({})));
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  const res = NextResponse.json({ user: { id: user.id, email: user.email } });
  res.cookies.set(SESSION_COOKIE, await signSession(user.id), cookieOptions);
  return res;
});
