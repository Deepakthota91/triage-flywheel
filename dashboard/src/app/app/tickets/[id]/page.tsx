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
    return <p className="text-[14px] text-[var(--text-muted)]">Loading ticket…</p>;
  }

  if (isError || !ticket) {
    return (
      <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
        <p className="text-[14px] text-[var(--danger)]">Ticket not found or failed to load.</p>
        <div className="flex gap-3">
          <Button variant="secondary" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
          <Link href="/app/tickets" className="text-[14px] text-[var(--accent)] hover:underline">
            Back to tickets
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[920px] space-y-8">
      <div className="space-y-2 border-b border-[var(--rule)] pb-4">
        <Link href="/app/tickets" className="text-[13px] text-[var(--accent)] hover:underline">
          Back to tickets
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-semibold tracking-tight">{ticket.subject}</h1>
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral" showIcon={false}>{ticket.tier}</Badge>
            <Badge
              tone={
                ticket.status === "AUTO_RESOLVED" || ticket.status === "HUMAN_RESOLVED"
                  ? "success"
                  : ticket.status === "UNRESOLVED"
                    ? "danger"
                    : "warn"
              }
            >
              {ticket.status.replace(/_/g, " ")}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 text-[13px] text-[var(--text-muted)] tabular-nums">
          <span className="font-mono">{ticket.id}</span>
          <span>Service: {ticket.service_name}</span>
          <span>Channel: {ticket.channel}</span>
          <span>Sentiment: {ticket.sentiment}</span>
          <span>Created: {formatDateTime(ticket.created_at)}</span>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-[16px] font-semibold">Customer inquiry</h2>
        <p className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[14px]">
          {ticket.body}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-[16px] font-semibold">Triage rationale</h2>
        <p className="text-[14px] text-[var(--text-muted)]">{ticket.triage_rationale}</p>
        {ticket.escalation_reason ? (
          <p className="text-[14px] text-[var(--warn)]">
            Escalation reason: {ticket.escalation_reason}
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold">Stage-by-stage trace</h2>
        <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)]">
          {ticket.trace.map((step) => (
            <div key={step.step} className="flex items-center justify-between gap-4 px-4 py-2.5 text-[14px]">
              <div>
                <span className="font-semibold">{step.stage}:</span>{" "}
                <span className="text-[var(--text-muted)]">{step.summary}</span>
              </div>
              <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                {step.duration_ms} ms
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold">Claims &amp; evidence</h2>
        <div className="space-y-3">
          {ticket.claims.map((claim) => (
            <div
              key={claim.id}
              className="space-y-2 rounded-[var(--radius-table)] border border-[var(--rule)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-medium">{claim.text}</span>
                <Badge tone={claim.status === "VERIFIED" ? "success" : "danger"}>
                  {claim.status === "VERIFIED" ? "Verified" : "Unverified"}
                </Badge>
              </div>
              <blockquote className="border-l-2 border-[var(--rule)] pl-3 text-[13px] text-[var(--text-muted)]">
                &ldquo;{claim.source_quote}&rdquo; — {claim.source_title}
              </blockquote>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold">Final answer &amp; resolution</h2>
        {ticket.answer ? (
          <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4">
            <p className="text-[14px]">{ticket.answer}</p>
            <div className="flex flex-wrap gap-4 text-[13px] text-[var(--text-muted)]">
              <span>Resolved by: {ticket.resolved_by ?? "Engine"}</span>
              <span>Source: {ticket.resolution_source ?? "RAG"}</span>
              {ticket.feedback ? (
                <span>
                  Customer feedback: {ticket.feedback.helpful ? "Helpful" : "Not helpful"}
                </span>
              ) : null}
            </div>
            {ticket.citations.length > 0 ? (
              <div className="border-t border-[var(--rule)] pt-2 text-[13px] text-[var(--text-muted)]">
                Citations:{" "}
                {ticket.citations.map((c) => `${c.title} (${c.section})`).join(", ")}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-[14px] text-[var(--text-muted)]">
            No final answer sent yet. Ticket is currently{" "}
            {ticket.status.replace(/_/g, " ").toLowerCase()}.
          </p>
        )}
      </section>
    </div>
  );
}
