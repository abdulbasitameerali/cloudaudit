import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";

/** GET /api/auth/me — the logged-in user's public profile. */
export const GET = withErrors(async () => {
  const user = await requireUser();
  return NextResponse.json({ user });
});
