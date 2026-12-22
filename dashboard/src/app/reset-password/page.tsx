"use client";

import * as React from "react";
import Link from "next/link";
import { PublicShell } from "@/site/public-shell";

export default function ResetPasswordPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-[440px] py-14">
        <div className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6 shadow-[var(--shadow-card)]">
          <h1 className="text-[20px] font-semibold tracking-tight">
            Password reset
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Contact your agency administrator to reset your staff credentials, or return to the
            sign-in page.
          </p>
          <Link
            href="/login"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[13px] font-medium hover:bg-[var(--surface)]"
          >
            Back to log in
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
