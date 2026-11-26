"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Clock,
  FileText,
  Inbox,
  LogOut,
  Menu,
  Search,
  Settings,
  Terminal,
  Ticket,
  X,
} from "lucide-react";
import type { UserProfile } from "@/lib/api/types";
import { apiClient } from "@/lib/api/client";
import { canAccessSection, type AppSection } from "@/lib/auth/session";
import { messages } from "@/lib/i18n/messages";
import { Button, Dialog, DialogContent } from "@/ui";

interface NavItem {
  href: string;
  label: string;
  section: AppSection;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/app", label: messages.dashboardNav.overview, section: "overview", icon: BarChart3 },
  { href: "/app/tickets", label: messages.dashboardNav.tickets, section: "tickets", icon: Ticket },
  { href: "/app/queue", label: messages.dashboardNav.queue, section: "queue", icon: Inbox },
  { href: "/app/knowledge", label: messages.dashboardNav.knowledge, section: "knowledge", icon: FileText },
  { href: "/app/expiry", label: messages.dashboardNav.expiry, section: "expiry", icon: Clock },
  { href: "/app/coverage", label: messages.dashboardNav.coverage, section: "coverage", icon: Search },
  { href: "/app/runbooks", label: messages.dashboardNav.runbooks, section: "runbooks", icon: BookOpen },
  { href: "/app/settings", label: messages.dashboardNav.settings, section: "settings", icon: Settings },
  { href: "/app/test-console", label: messages.dashboardNav.testConsole, section: "testConsole", icon: Terminal },
];

const IDLE_WARNING_MS = 25 * 60 * 1000;

export function DashboardShell({
  user,
  children,
}: {
  user: UserProfile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [idleWarningOpen, setIdleWarningOpen] = React.useState(false);

  const visibleNav = React.useMemo(
    () => NAV_ITEMS.filter((item) => canAccessSection(user.role, item.section)),
    [user.role]
  );

  // Persistent alert banner for expired or failed docs (Admin only)
  const { data: docsData } = useQuery({
    queryKey: ["shell-docs-alerts", user.tenant_id],
    queryFn: () => apiClient.listDocuments(),
    enabled: canAccessSection(user.role, "knowledge"),
  });

  const expiredCount =
    docsData?.items.filter((d) => d.status === "EXPIRED").length ?? 0;
  const failedCount =
    docsData?.items.filter((d) => d.status === "FAILED").length ?? 0;

  React.useEffect(() => {
    let timer = window.setTimeout(() => setIdleWarningOpen(true), IDLE_WARNING_MS);
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdleWarningOpen(true), IDLE_WARNING_MS);
    };
    const events = ["mousedown", "keydown", "scroll"];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, []);

  async function handleLogout() {
    await apiClient.logout();
    queryClient.clear();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Desktop sidebar */}
      <aside className="hidden w-[224px] shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--surface)] lg:flex">
        <div className="flex h-14 items-center border-b border-[var(--rule)] px-4">
          <Link href="/app" className="text-[15px] font-semibold tracking-tight">
            {messages.brand.name}
          </Link>
        </div>
        <nav aria-label="Agency navigation" className="flex-1 space-y-0.5 p-3">
          {visibleNav.map((item) => {
            const active =
              item.href === "/app"
                ? pathname === "/app"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-[var(--radius-control)] px-3 py-2 text-[14px] transition-colors ${
                  active
                    ? "bg-[var(--bg)] font-semibold text-[var(--ink)] border border-[var(--rule)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg)]/60 hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile / tablet drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-[240px] flex-col border-r border-[var(--rule)] bg-[var(--bg)]">
            <div className="flex h-14 items-center justify-between border-b border-[var(--rule)] px-4">
              <span className="text-[15px] font-semibold">{messages.brand.name}</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setDrawerOpen(false)}
                className="rounded-[4px] p-1 text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile agency navigation" className="space-y-0.5 p-3">
              {visibleNav.map((item) => {
                const active =
                  item.href === "/app"
                    ? pathname === "/app"
                    : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-2.5 rounded-[var(--radius-control)] px-3 py-2 text-[14px] ${
                      active
                        ? "bg-[var(--surface)] font-semibold text-[var(--ink)]"
                        : "text-[var(--text-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-[var(--rule)] bg-[var(--bg)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--rule)] lg:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
            <span className="text-[14px] font-semibold text-[var(--ink)]">
              {user.tenant_name ?? "Agency workspace"}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden text-[13px] text-[var(--text-muted)] sm:block">
              <span>{user.name}</span>
              <span className="ml-2 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                {user.role}
              </span>
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Log out</span>
            </Button>
          </div>
        </header>

        {expiredCount > 0 || failedCount > 0 ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--warn-bg)] px-4 py-2 text-[13px] text-[var(--warn)] sm:px-6"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>
                {expiredCount > 0 ? `${expiredCount} expired document(s) excluded from answers. ` : ""}
                {failedCount > 0 ? `${failedCount} document(s) failed ingestion.` : ""}
              </span>
            </div>
            <div className="flex gap-4 font-medium underline">
              {expiredCount > 0 ? <Link href="/app/expiry">Review expiry</Link> : null}
              {failedCount > 0 ? <Link href="/app/knowledge">Review knowledge base</Link> : null}
            </div>
          </div>
        ) : null}

        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-[1200px]">{children}</div>
        </main>
      </div>

      <Dialog open={idleWarningOpen} onOpenChange={setIdleWarningOpen}>
        <DialogContent
          title="Session inactivity notice"
          description="Your session will expire after 30 minutes of inactivity."
        >
          <div className="space-y-4">
            <p className="text-[14px] text-[var(--text-muted)]">
              You have been inactive for 25 minutes. Continue working to keep
              your session active, or log out now.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={handleLogout}>
                Log out
              </Button>
              <Button
                variant="primary"
                onClick={() => setIdleWarningOpen(false)}
              >
                Continue session
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
