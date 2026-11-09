import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/server/session";
import { withErrors } from "@/lib/server/errors";

export const POST = withErrors(async () => {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
