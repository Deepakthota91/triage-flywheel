"use client";

import Link from "next/link";
import { Button } from "@/ui";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main-content"
      className="mx-auto max-w-[640px] space-y-4 px-6 py-20"
    >
      <h1 className="text-[24px] font-semibold">Something went wrong</h1>
      <p className="text-[16px] text-[var(--text-muted)]">
        An unexpected error interrupted this page. Try reloading the view, or
        return to the home page.
      </p>
      <div className="flex gap-3">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
        >
          Return home
        </Link>
      </div>
    </main>
  );
}
