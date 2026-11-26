import type { UserProfile, UserRole } from "@/lib/api/types";

export const SESSION_COOKIE_NAME = "tf_session";

export type AppSection =
  | "overview"
  | "tickets"
  | "queue"
  | "knowledge"
  | "expiry"
  | "coverage"
  | "runbooks"
  | "settings"
  | "testConsole";

const ROLE_ALLOWED_SECTIONS: Record<UserRole, Set<AppSection>> = {
  ADMIN: new Set([
    "overview",
    "tickets",
    "queue",
    "knowledge",
    "expiry",
    "coverage",
    "runbooks",
    "settings",
    "testConsole",
  ]),
  RESOLVER: new Set([
    "overview",
    "tickets",
    "queue",
    "coverage",
    "runbooks",
    "testConsole",
  ]),
  VIEWER: new Set(["overview", "tickets", "coverage"]),
  OPERATOR: new Set(),
};

export function canAccessSection(role: UserRole, section: AppSection): boolean {
  return ROLE_ALLOWED_SECTIONS[role]?.has(section) ?? false;
}

export function sectionForAppPath(pathname: string): AppSection | null {
  if (pathname === "/app" || pathname === "/app/") return "overview";
  if (pathname.startsWith("/app/tickets")) return "tickets";
  if (pathname.startsWith("/app/queue")) return "queue";
  if (pathname.startsWith("/app/knowledge")) return "knowledge";
  if (pathname.startsWith("/app/expiry")) return "expiry";
  if (pathname.startsWith("/app/coverage")) return "coverage";
  if (pathname.startsWith("/app/runbooks")) return "runbooks";
  if (pathname.startsWith("/app/settings")) return "settings";
  if (pathname.startsWith("/app/test-console")) return "testConsole";
  return null;
}

export function isSafeNextPath(nextPath: string | null): string {
  if (!nextPath) return "/app";
  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) return "/app";
  if (nextPath.startsWith("/app") || nextPath.startsWith("/operator")) {
    return nextPath;
  }
  return "/app";
}

export function encodeSessionCookie(user: UserProfile): string {
  const payload = JSON.stringify({ user, exp: Date.now() + 12 * 3600 * 1000 });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeSessionCookie(value: string | undefined): UserProfile | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { user?: UserProfile; exp?: number };
    if (!parsed.user || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}
