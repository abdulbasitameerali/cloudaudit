import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { ApiError, withErrors } from "@/lib/server/errors";
import { consumeToken } from "@/lib/server/tokens";
import { tokenSchema } from "@/lib/validation";
import { clientIp, enforceLimit } from "@/lib/server/rate-limit";

/** POST /api/auth/verify-email { token } — works without being logged in (the link may open in another browser). */
export const POST = withErrors(async (req: Request) => {
  await enforceLimit("token:ip", clientIp(req));
  const { token } = tokenSchema.parse(await req.json().catch(() => ({})));
  const userId = await consumeToken(token, "VERIFY_EMAIL");
  if (!userId) throw new ApiError(400, "INVALID_TOKEN", "This verification link is invalid or has expired. Request a new one from the app.");
  await prisma.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
  return NextResponse.json({ ok: true });
});
