import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { decodeSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth/session";

export default async function OperatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const user = decodeSessionCookie(raw);

  if (!user || user.role !== "OPERATOR") {
    notFound();
  }

  return <>{children}</>;
}
