import { NextRequest, NextResponse } from "next/server";
import {
  decodeSessionCookie,
  encodeSessionCookie,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { handleMockApi } from "@/mocks/router";

async function dispatch(req: NextRequest) {
  const cookieValue = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = decodeSessionCookie(cookieValue);

  let body: unknown = undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      const text = await req.text();
      if (text) body = JSON.parse(text);
    } catch {
      body = undefined;
    }
  }

  const headers: Record<string, string | undefined> = {};
  req.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });

  const result = await handleMockApi({
    method: req.method,
    pathname: req.nextUrl.pathname,
    searchParams: req.nextUrl.searchParams,
    body,
    user,
    headers,
  });

  const response =
    result.status === 204
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json(result.body ?? {}, { status: result.status });

  if (result.setSessionUser !== undefined) {
    if (result.setSessionUser === null) {
      response.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    } else {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        encodeSessionCookie(result.setSessionUser),
        {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 12 * 3600,
        }
      );
    }
  }

  return response;
}

export async function GET(req: NextRequest) {
  return dispatch(req);
}
export async function POST(req: NextRequest) {
  return dispatch(req);
}
export async function PUT(req: NextRequest) {
  return dispatch(req);
}
export async function PATCH(req: NextRequest) {
  return dispatch(req);
}
export async function DELETE(req: NextRequest) {
  return dispatch(req);
}
