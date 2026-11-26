"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { messages } from "@/lib/i18n/messages";

const navLinks = [
  { href: "/how-it-works", label: messages.nav.howItWorks },
  { href: "/docs", label: messages.nav.docs },
  { href: "/pricing", label: messages.nav.pricing },
  { href: "/security", label: messages.nav.security },
];

export function PublicShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="border-b border-[var(--rule)] bg-[var(--bg)]">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link
              href="/"
              className="text-[16px] font-semibold tracking-tight text-[var(--ink)]"
            >
              {messages.brand.name}
            </Link>
            <nav aria-label="Main navigation" className="hidden md:flex md:items-center md:gap-6">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`text-[14px] transition-colors ${
                      active
                        ? "font-semibold text-[var(--ink)]"
                        : "text-[var(--text-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex md:items-center md:gap-4">
            <Link
              href="/login"
              className="text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--ink)]"
            >
              {messages.nav.login}
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              {messages.nav.getApiKey}
            </Link>
          </div>

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--rule)] text-[var(--ink)] md:hidden"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? (
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </div>

        {mobileOpen ? (
          <div className="border-t border-[var(--rule)] bg-[var(--bg)] px-4 py-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="text-[14px] font-medium text-[var(--ink)]"
                >
                  {item.label}
                </Link>
              ))}
              <div className="flex flex-col gap-2 border-t border-[var(--rule)] pt-3">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="text-[14px] font-medium text-[var(--text-muted)]"
                >
                  {messages.nav.login}
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-9 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)]"
                >
                  {messages.nav.getApiKey}
                </Link>
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="flex-1 px-4 sm:px-6">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>

      <footer className="border-t border-[var(--rule)] bg-[var(--bg)]">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-4 py-8 text-[14px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="font-medium text-[var(--ink)]">
            {messages.brand.name}
          </span>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-6">
            <Link href="/status" className="hover:text-[var(--ink)]">
              Status
            </Link>
            <Link href="/security" className="hover:text-[var(--ink)]">
              Security
            </Link>
            <Link href="/legal/terms" className="hover:text-[var(--ink)]">
              Terms
            </Link>
            <Link href="/legal/privacy" className="hover:text-[var(--ink)]">
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
