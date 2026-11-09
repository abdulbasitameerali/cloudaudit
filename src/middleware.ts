import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/server/session";

const AUTH_PAGES = ["/login", "/signup"];

export async function middleware(req: NextRequest) {
  const userId = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = req.nextUrl;

  // Logged-in users don't need the auth pages.
  if (AUTH_PAGES.includes(pathname)) {
    return userId ? NextResponse.redirect(new URL("/dashboard", req.url)) : NextResponse.next();
  }

  if (!userId) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/scans/:path*", "/dashboard/:path*", "/settings/:path*", "/login", "/signup"] };
