"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { PublicShell } from "@/site/public-shell";
import { apiClient } from "@/lib/api/client";
import { Badge } from "@/ui";
import { formatDateTime } from "@/lib/format";

export default function StatusPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["platform-status"],
    queryFn: () => apiClient.getPlatformStatus(),
  });

  return (
    <PublicShell>
      <div className="max-w-[76ch] space-y-8 py-14">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-6">
          <div className="space-y-1">
            <h1 className="text-[32px] font-semibold tracking-tight">
              Platform status
            </h1>
            <p className="text-[16px] text-[var(--text-muted)]">
              Current health of shared platform services.
            </p>
          </div>
          {data ? (
            <Badge tone={data.overall === "OPERATIONAL" ? "success" : "warn"}>
              {data.overall === "OPERATIONAL"
                ? "All systems operational"
                : "Partial degradation"}
            </Badge>
          ) : null}
        </header>

        {isLoading ? (
          <p className="text-[14px] text-[var(--text-muted)]">
            Checking service health…
          </p>
        ) : isError ? (
          <div className="rounded-[var(--radius-table)] border border-[var(--rule)] p-4">
            <p className="text-[14px] text-[var(--danger)]">
              Unable to load platform health.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-2 text-[14px] font-medium text-[var(--accent)] hover:underline"
            >
              Retry
            </button>
          </div>
        ) : data ? (
          <>
            <section className="space-y-3">
              <h2 className="text-[18px] font-semibold">Components</h2>
              <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)]">
                {data.components.map((comp) => (
                  <div
                    key={comp.name}
                    className="flex items-center justify-between gap-4 px-4 py-3.5"
                  >
                    <div>
                      <div className="text-[14px] font-medium">{comp.name}</div>
                      <div className="text-[12px] text-[var(--text-muted)] tabular-nums">
                        Checked {formatDateTime(comp.updated_at)}
                      </div>
                    </div>
                    <Badge tone={comp.state === "OPERATIONAL" ? "success" : "warn"}>
                      {comp.state === "OPERATIONAL" ? "Operational" : "Degraded"}
                    </Badge>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-[18px] font-semibold">Incident history</h2>
              <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)]">
                {data.incidents.map((inc) => (
                  <div key={inc.id} className="space-y-1.5 px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[15px] font-medium">{inc.title}</span>
                      <Badge tone={inc.state === "RESOLVED" ? "success" : "warn"}>
                        {inc.state === "RESOLVED" ? "Resolved" : "Monitoring"}
                      </Badge>
                    </div>
                    <p className="text-[14px] text-[var(--text-muted)]">
                      {inc.summary}
                    </p>
                    <p className="text-[12px] text-[var(--text-muted)] tabular-nums">
                      {formatDateTime(inc.started_at)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </PublicShell>
  );
}
