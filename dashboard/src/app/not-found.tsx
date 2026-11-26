import Link from "next/link";
import { PublicShell } from "@/site/public-shell";

export default function NotFoundPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-[640px] space-y-4 py-16">
        <h1 className="text-[32px] font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="text-[16px] text-[var(--text-muted)]">
          The page you requested does not exist or has moved. Check the address
          or return to the main site.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Return home
          </Link>
          <Link
            href="/docs"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            Read API docs
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
