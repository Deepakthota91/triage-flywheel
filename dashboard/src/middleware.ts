import { NextRequest, NextResponse } from "next/server";
import {
  decodeSessionCookie,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = decodeSessionCookie(cookieVal);

  if (pathname.startsWith("/operator")) {
    if (!user || user.role !== "OPERATOR") {
      return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/app")) {
    if (!user || user.role === "OPERATOR") {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/operator/:path*"],
};
