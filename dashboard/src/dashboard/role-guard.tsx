"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { canAccessSection, type AppSection } from "@/lib/auth/session";
import { messages } from "@/lib/i18n/messages";

export function RoleGuard({
  section,
  children,
}: {
  section: AppSection;
  children: React.ReactNode;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["auth-session"],
    queryFn: () => apiClient.getSession(),
  });

  if (isLoading) {
    return (
      <p className="py-8 text-[14px] text-[var(--text-muted)]">
        {messages.states.loading}
      </p>
    );
  }

  if (!data?.user || !canAccessSection(data.user.role, section)) {
    return (
      <div
        role="alert"
        className="max-w-[560px] space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-6"
      >
        <h1 className="text-[20px] font-semibold">{messages.states.deniedTitle}</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          {messages.states.deniedBody}
        </p>
        <Link
          href="/app"
          className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[14px] font-medium hover:bg-[var(--surface)]"
        >
          Return to Overview
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
