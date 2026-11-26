"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/ui";

export default function CoveragePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-gaps"],
    queryFn: () => apiClient.listCoverageGaps(),
  });

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">
          Coverage gaps
        </h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Customer questions that failed claim verification or escalated for
          missing policy evidence, grouped by service and topic.
        </p>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Loading coverage gaps…</p>
      ) : !data?.items.length ? (
        <EmptyState
          title="No coverage gaps recorded"
          description="Questions that fail grounding will appear here so you know which document to add."
        />
      ) : (
        <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)]">
          {data.items.map((gap) => (
            <div key={gap.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">
                    {gap.service_name}
                  </span>
                  <h2 className="text-[16px] font-semibold">{gap.topic}</h2>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-[14px] font-semibold tabular-nums">
                    {gap.count} questions
                  </span>
                  <Link
                    href="/app/knowledge"
                    className="inline-flex h-8 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-3 text-[13px] font-medium hover:bg-[var(--surface)]"
                  >
                    Add a document
                  </Link>
                </div>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-[13px] text-[var(--text-muted)]">
                {gap.example_queries.map((q) => (
                  <li key={q}>&ldquo;{q}&rdquo;</li>
                ))}
              </ul>
              <p className="text-[12px] text-[var(--text-muted)] tabular-nums">
                Last seen {formatDateTime(gap.last_seen_at)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
