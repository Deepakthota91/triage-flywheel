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
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const [reply, setReply] = React.useState("");
  const [rootCause, setRootCause] = React.useState("");
  const [fixSteps, setFixSteps] = React.useState("");
  const [category, setCategory] = React.useState("Policy exception");
  const [outcome, setOutcome] = React.useState<"EFFECTIVE" | "INEFFECTIVE">("EFFECTIVE");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["queue"],
    queryFn: () => apiClient.listQueue(),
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
      notify({ title: "Escalation claimed", description: "Auto-releases after 30m idle.", tone: "success" });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) => apiClient.releaseTicket(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      notify({ title: "Escalation released" });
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
        title: "Escalation resolved",
        description: "Signed ticket.resolved webhook queued.",
        tone: "success",
      });
    },
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Human queue</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            SLA-sorted escalations with 30-minute idle auto-release.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          Refresh queue
        </Button>
      </header>

      {isLoading ? (
        <p className="text-[13px] text-[var(--text-muted)]">Loading queue…</p>
      ) : isError ? (
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6">
          <p className="text-[13px] text-[var(--danger)]">Unable to load human queue.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          title="Human queue is clear"
          description="Escalated tickets and explicit human handoff requests appear here ordered by SLA deadline."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] shadow-[var(--shadow-card)]">
            {data.items.map((t) => {
              const active = selectedTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full space-y-1 p-3.5 text-left transition-colors cursor-pointer ${
                    active ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--surface)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
                      {t.id}
                    </span>
                    {t.sla_deadline ? (
                      <Badge tone="warn" showIcon={false}>
                        <span className="tabular-nums">{formatCountdown(t.sla_deadline)}</span>
                      </Badge>
                    ) : null}
                  </div>
                  <div className="text-[13px] font-semibold text-[var(--ink)]">{t.subject ?? t.reason}</div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    Status: {t.status}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedTicket ? (
            <div className="space-y-5 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="text-[16px] font-semibold">{selectedTicket.subject ?? selectedTicket.id}</h2>
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    Reason: {selectedTicket.reason ?? "Escalated"} · Status: {selectedTicket.status}
                  </p>
                </div>
                <div className="flex gap-2">
                  {selectedTicket.status !== "CLAIMED" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => claimMutation.mutate(selectedTicket.id)}
                      disabled={claimMutation.isPending}
                    >
                      Claim
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => releaseMutation.mutate(selectedTicket.id)}
                      disabled={releaseMutation.isPending}
                    >
                      Release
                    </Button>
                  )}
                </div>
              </div>

              {selectedTicket.packet ? (
                <pre className="max-h-48 overflow-auto rounded-[6px] border border-[var(--rule)] bg-[var(--surface)] p-3 text-[12px] font-mono">
                  {JSON.stringify(selectedTicket.packet, null, 2)}
                </pre>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  resolveMutation.mutate(selectedTicket.id);
                }}
                className="space-y-4 border-t border-[var(--rule)] pt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold">Resolution &amp; reply</h3>
                  <Badge tone="warn">Draft, human approval required</Badge>
                </div>

                <Textarea
                  label="Customer reply"
                  rows={4}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  required
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Root cause"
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
                  label="Fix steps"
                  rows={2}
                  value={fixSteps}
                  onChange={(e) => setFixSteps(e.target.value)}
                  required
                />

                <div className="w-44">
                  <Select
                    label="Outcome"
                    value={outcome}
                    onValueChange={(v) => setOutcome(v as "EFFECTIVE" | "INEFFECTIVE")}
                    options={[
                      { value: "EFFECTIVE", label: "Effective" },
                      { value: "INEFFECTIVE", label: "Ineffective" },
                    ]}
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" disabled={resolveMutation.isPending}>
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
