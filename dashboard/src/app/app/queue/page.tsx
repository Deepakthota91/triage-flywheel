"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import type { TicketItem } from "@/lib/api/types";
import { formatCountdown } from "@/lib/format";
import { RoleGuard } from "@/dashboard/role-guard";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Textarea,
  useToast,
} from "@/ui";

function QueueContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [tier, setTier] = React.useState("ALL");
  const [service, setService] = React.useState("ALL");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const [reply, setReply] = React.useState("");
  const [rootCause, setRootCause] = React.useState("");
  const [fixSteps, setFixSteps] = React.useState("");
  const [category, setCategory] = React.useState("Policy exception");
  const [outcome, setOutcome] = React.useState<"EFFECTIVE" | "INEFFECTIVE">("EFFECTIVE");

  const { data: servicesData } = useQuery({
    queryKey: ["services"],
    queryFn: () => apiClient.listServices(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["queue", tier, service],
    queryFn: () => apiClient.listQueue({ tier, service }),
  });

  const selectedTicket: TicketItem | undefined = React.useMemo(() => {
    if (!data?.items.length) return undefined;
    return data.items.find((t) => t.id === selectedId) ?? data.items[0];
  }, [data, selectedId]);

  React.useEffect(() => {
    if (selectedTicket) {
      setReply(selectedTicket.draft_remediation ?? "");
    }
  }, [selectedTicket]);

  const claimMutation = useMutation({
    mutationFn: (id: string) => apiClient.claimTicket(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      notify({ title: "Ticket claimed", description: "Auto-releases after 30 minutes if idle.", tone: "success" });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) => apiClient.releaseTicket(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      notify({ title: "Ticket released" });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.resolveTicket(id, {
        reply,
        root_cause: rootCause,
        fix_steps: fixSteps,
        category,
        outcome,
      }),
    onSuccess: () => {
      setRootCause("");
      setFixSteps("");
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      queryClient.invalidateQueries({ queryKey: ["overview-stats"] });
      notify({
        title: "Ticket resolved",
        description: "Signed webhook ticket.resolved queued for your agency endpoint.",
        tone: "success",
      });
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Human queue</h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Sorted by SLA deadline. Claimed tickets auto-release after 30 minutes of inactivity.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="w-36">
            <Select
              label="Tier"
              value={tier}
              onValueChange={setTier}
              options={[
                { value: "ALL", label: "All tiers" },
                { value: "HARD", label: "Hard" },
                { value: "MODERATE", label: "Moderate" },
              ]}
            />
          </div>
          <div className="w-44">
            <Select
              label="Service"
              value={service}
              onValueChange={setService}
              options={[
                { value: "ALL", label: "All services" },
                ...(servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []),
              ]}
            />
          </div>
        </div>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Loading queue…</p>
      ) : isError ? (
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
          <p className="text-[14px] text-[var(--danger)]">Unable to load human queue.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          title="Human queue is clear"
          description="Escalated tickets and customer requests for a person will appear here ordered by SLA deadline."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)]">
            {data.items.map((t) => {
              const active = selectedTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full space-y-1.5 p-3.5 text-left transition-colors cursor-pointer ${
                    active ? "bg-[var(--surface)]" : "hover:bg-[var(--surface)]/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] text-[var(--text-muted)]">
                      {t.id}
                    </span>
                    <Badge tone="warn" showIcon={false}>
                      <span className="tabular-nums">{formatCountdown(t.sla_deadline)}</span>
                    </Badge>
                  </div>
                  <div className="text-[14px] font-medium text-[var(--ink)]">{t.subject}</div>
                  <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                    <span>{t.service_name}</span>
                    <span>{t.claimed_by ? `Claimed by ${t.claimed_by}` : "Unclaimed"}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedTicket ? (
            <div className="space-y-6 rounded-[var(--radius-table)] border border-[var(--rule)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rule)] pb-4">
                <div className="space-y-1">
                  <h2 className="text-[18px] font-semibold">{selectedTicket.subject}</h2>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {selectedTicket.service_name} · Sentiment: {selectedTicket.sentiment} ·{" "}
                    <span className="tabular-nums">
                      SLA {formatCountdown(selectedTicket.sla_deadline)}
                    </span>
                  </p>
                </div>
                <div className="flex gap-2">
                  {selectedTicket.status === "IN_HUMAN_QUEUE" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => claimMutation.mutate(selectedTicket.id)}
                      disabled={claimMutation.isPending}
                    >
                      Claim ticket
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => releaseMutation.mutate(selectedTicket.id)}
                      disabled={releaseMutation.isPending}
                    >
                      Release claim
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[14px] font-semibold">Packet summary</h3>
                <p className="rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] p-3 text-[14px]">
                  {selectedTicket.body}
                </p>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Escalation note: {selectedTicket.escalation_reason ?? selectedTicket.triage_rationale}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  resolveMutation.mutate(selectedTicket.id);
                }}
                className="space-y-4 border-t border-[var(--rule)] pt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold">Customer reply &amp; resolution</h3>
                  <Badge tone="warn">Draft, human approval required</Badge>
                </div>

                <Textarea
                  label="Reply to send via webhook"
                  rows={4}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  required
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Root cause"
                    placeholder="e.g., Meter multiplier mismatch after swap"
                    value={rootCause}
                    onChange={(e) => setRootCause(e.target.value)}
                    required
                  />
                  <Select
                    label="Category"
                    value={category}
                    onValueChange={setCategory}
                    options={[
                      { value: "Policy exception", label: "Policy exception" },
                      { value: "Missing documentation", label: "Missing documentation" },
                      { value: "Account verification", label: "Account verification" },
                    ]}
                  />
                </div>

                <Textarea
                  label="Fix steps (stored for agency runbooks)"
                  rows={2}
                  placeholder="Steps taken to verify and resolve..."
                  value={fixSteps}
                  onChange={(e) => setFixSteps(e.target.value)}
                  required
                />

                <div className="w-48">
                  <Select
                    label="Outcome confirmation"
                    value={outcome}
                    onValueChange={(v) => setOutcome(v as "EFFECTIVE" | "INEFFECTIVE")}
                    options={[
                      { value: "EFFECTIVE", label: "Effective" },
                      { value: "INEFFECTIVE", label: "Ineffective" },
                    ]}
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={resolveMutation.isPending}
                  >
                    {resolveMutation.isPending ? "Submitting…" : "Send reply and resolve"}
                  </Button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function QueuePage() {
  return (
    <RoleGuard section="queue">
      <QueueContent />
    </RoleGuard>
  );
}
