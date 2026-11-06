import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { SESSION_COOKIE, cookieOptions, signSession } from "@/lib/server/session";
import { credentialsSchema } from "@/lib/validation";

export const POST = withErrors(async (req: Request) => {
  const { email, password } = credentialsSchema.parse(await req.json().catch(() => ({})));
  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  try {
    user = await prisma.user.create({ data: { email, passwordHash }, select: { id: true, email: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists");
    throw e;
  }
  const res = NextResponse.json({ user }, { status: 201 });
  res.cookies.set(SESSION_COOKIE, await signSession(user.id), cookieOptions);
  return res;
});
