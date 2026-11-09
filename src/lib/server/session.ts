import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ca_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be set (min 32 chars)");
  return new TextEncoder().encode(s);
}

/**
 * `ver` is the user's tokenVersion when the session was issued. Bumping tokenVersion
 * (password reset, "log out everywhere") makes every older session invalid.
 */
export async function signSession(userId: string, tokenVersion = 0): Promise<string> {
  return new SignJWT({ ver: tokenVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
}

export interface SessionClaims {
  userId: string;
  /** Sessions issued before versioning existed have no claim and count as version 0. */
  tokenVersion: number;
}

/** Signature + expiry only (no database). Safe for middleware; use getUserId() for the full check. */
export async function verifySessionClaims(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    return { userId: payload.sub, tokenVersion: typeof payload.ver === "number" ? payload.ver : 0 };
  } catch {
    return null;
  }
}

export async function verifySession(token: string | undefined): Promise<string | null> {
  return (await verifySessionClaims(token))?.userId ?? null;
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
};
