import { http, HttpResponse } from "msw";
import type { UserProfile } from "@/lib/api/types";
import { handleMockApi } from "./router";

let mswSessionUser: UserProfile | null = null;

export function setMswSessionUser(user: UserProfile | null) {
  mswSessionUser = user;
}

export const handlers = [
  http.all("/api/v1/*", async ({ request }) => {
    const url = new URL(request.url);
    let body: unknown = undefined;
    if (request.method !== "GET" && request.method !== "HEAD") {
      try {
        body = await request.json();
      } catch {
        body = undefined;
      }
    }
    const headers: Record<string, string | undefined> = {};
    request.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });

    const result = await handleMockApi({
      method: request.method,
      pathname: url.pathname,
      searchParams: url.searchParams,
      body,
      user: mswSessionUser,
      headers,
    });

    if (result.setSessionUser !== undefined) {
      mswSessionUser = result.setSessionUser;
    }

    if (result.status === 204) {
      return new HttpResponse(null, { status: 204 });
    }
    return HttpResponse.json(result.body as Record<string, unknown>, {
      status: result.status,
    });
  }),
];
