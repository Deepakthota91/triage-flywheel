"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { Badge, Button } from "@/ui";

export default function TicketDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const { data: ticket, isLoading, isError, refetch } = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => apiClient.getTicket(id),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return <p className="text-[13px] text-[var(--text-muted)]">Loading ticket…</p>;
  }

  if (isError || !ticket) {
    return (
      <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6">
        <p className="text-[13px] text-[var(--danger)]">Ticket not found or failed to load.</p>
        <div className="flex gap-3">
          <Button variant="secondary" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
          <Link href="/app/tickets" className="text-[13px] text-[var(--accent)] hover:underline">
            Back to tickets
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[960px] space-y-5">
      <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]">
        <Link href="/app/tickets" className="text-[12px] font-medium text-[var(--accent)] hover:underline">
          ← Back to tickets
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[20px] font-semibold tracking-tight">{ticket.subject}</h1>
          <div className="flex gap-2">
            <Badge tone="neutral" showIcon={false}>{ticket.tier ?? "PENDING"}</Badge>
            <Badge tone={ticket.status === "RESOLVED" ? "success" : "warn"}>{ticket.status}</Badge>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-[var(--text-muted)] tabular-nums">
          <span className="font-mono">{ticket.id}</span>
          <span>Source: {ticket.resolution_source ?? "Pending"}</span>
          <span>Created: {formatDateTime(ticket.created_at)}</span>
        </div>
      </div>

      {ticket.body ? (
        <section className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]">
          <h2 className="mb-2 text-[14px] font-semibold">Customer message</h2>
          <p className="text-[13px] text-[var(--ink)]">{ticket.body}</p>
        </section>
      ) : null}

      <section className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="mb-2 text-[14px] font-semibold">Final answer</h2>
        {ticket.answer ? (
          <p className="text-[13px] leading-[1.6]">{ticket.answer}</p>
        ) : (
          <p className="text-[13px] text-[var(--text-muted)]">
            No final answer recorded yet.
          </p>
        )}
      </section>
    </div>
  );
}
