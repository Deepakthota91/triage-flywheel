import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { decodeSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { DashboardShell } from "@/dashboard/dashboard-shell";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const user = decodeSessionCookie(raw);

  if (!user || user.role === "OPERATOR") {
    redirect("/login?next=/app");
  }

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
