import bcrypt from "bcryptjs";
import type { NextResponse } from "next/server";
import { SESSION_COOKIE, cookieOptions, signSession } from "./session";

export const BCRYPT_COST = 12;

/**
 * A bcrypt hash of a random throwaway string, compared against when the email doesn't exist.
 * That makes "no such user" take as long as "wrong password", so timing can't reveal which
 * emails have accounts.
 */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("cloudaudit-timing-equaliser-" + Math.random(), BCRYPT_COST));

export async function checkPassword(password: string, hash: string | undefined): Promise<boolean> {
  const ok = await bcrypt.compare(password, hash ?? (await getDummyHash()));
  return ok && hash !== undefined;
}

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);

export async function withSession<T>(res: NextResponse<T>, userId: string, tokenVersion: number): Promise<NextResponse<T>> {
  res.cookies.set(SESSION_COOKIE, await signSession(userId, tokenVersion), cookieOptions);
  return res;
}
