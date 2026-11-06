import { cookies } from "next/headers";
import { ApiError } from "./errors";
import { SESSION_COOKIE, verifySession } from "./session";

export async function getUserId(): Promise<string | null> {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Returns the logged-in user's id or throws 401. Every tenant-scoped query must use this id. */
export async function requireUserId(): Promise<string> {
  const id = await getUserId();
  if (!id) throw new ApiError(401, "UNAUTHORIZED", "Please log in");
  return id;
}
