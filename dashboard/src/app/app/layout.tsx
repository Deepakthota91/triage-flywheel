import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UserProfile } from "@/lib/api/types";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { DashboardShell } from "@/dashboard/dashboard-shell";

const FASTAPI_URL = process.env.FASTAPI_URL ?? "http://localhost:8000";

async function fetchServerSession(cookieValue: string): Promise<UserProfile | null> {
  try {
    const res = await fetch(`${FASTAPI_URL}/v1/auth/session`, {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${cookieValue}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: UserProfile };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!raw) {
    redirect("/login?next=/app");
  }

  const user = await fetchServerSession(raw);
  if (!user || user.role === "OPERATOR") {
    redirect("/login?next=/app");
  }

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
