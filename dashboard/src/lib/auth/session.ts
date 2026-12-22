import type { UserRole } from "@/lib/api/types";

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

export function isSafeNextPath(nextPath: string | null): string {
  if (!nextPath) return "/app";
  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) return "/app";
  if (nextPath.startsWith("/app")) {
    return nextPath;
  }
  return "/app";
}
