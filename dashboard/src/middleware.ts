import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE_NAME = "tf_session";

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (pathname.startsWith("/operator")) {
    return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
  }

  if (pathname.startsWith("/app")) {
    if (!sessionCookie) {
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
