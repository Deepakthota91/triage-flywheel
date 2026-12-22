"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Layers, Menu, X } from "lucide-react";
import { messages } from "@/lib/i18n/messages";

const navLinks = [
  { href: "/how-it-works", label: messages.nav.howItWorks },
  { href: "/docs", label: messages.nav.docs },
  { href: "/pricing", label: messages.nav.pricing },
  { href: "/security", label: messages.nav.security },
  { href: "/status", label: messages.nav.status },
];

export function PublicShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="sticky top-0 z-30 border-b border-[var(--rule)] bg-[var(--panel)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link
              href="/"
              className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-[var(--ink)]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-[var(--rail)] text-white">
                <Layers className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span>{messages.brand.name}</span>
            </Link>
            <nav aria-label="Main navigation" className="hidden md:flex md:items-center md:gap-1">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--surface)] text-[var(--ink)]"
                        : "text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex md:items-center md:gap-2.5">
            <Link
              href="/login"
              className="inline-flex h-8 items-center rounded-[6px] border border-[var(--rule)] bg-[var(--panel)] px-3 text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
            >
              {messages.nav.login}
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-8 items-center rounded-[6px] bg-[var(--accent)] px-3.5 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              {messages.nav.getApiKey}
            </Link>
          </div>

          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--rule)] bg-[var(--panel)] text-[var(--ink)] md:hidden"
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
          <div className="border-t border-[var(--rule)] bg-[var(--panel)] px-4 py-3 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-[6px] px-2 py-1.5 text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
                >
                  {item.label}
                </Link>
              ))}
              <div className="mt-2 flex gap-2 border-t border-[var(--rule)] pt-3">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-8 flex-1 items-center justify-center rounded-[6px] border border-[var(--rule)] text-[13px] font-medium"
                >
                  {messages.nav.login}
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-8 flex-1 items-center justify-center rounded-[6px] bg-[var(--accent)] text-[13px] font-medium text-[var(--accent-ink)]"
                >
                  {messages.nav.getApiKey}
                </Link>
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="flex-1 px-4 sm:px-6">
        <div className="mx-auto max-w-[1240px]">{children}</div>
      </main>

      <footer className="border-t border-[var(--rule)] bg-[var(--panel)]">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-4 py-6 text-[13px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="font-semibold text-[var(--ink)]">
            {messages.brand.name}
          </span>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-5">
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
