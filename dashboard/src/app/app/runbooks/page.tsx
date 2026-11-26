"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { RoleGuard } from "@/dashboard/role-guard";
import { Badge, Button, EmptyState, Textarea, useToast } from "@/ui";

function RunbooksContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editSteps, setEditSteps] = React.useState("");

  const { data: sessionData } = useQuery({
    queryKey: ["auth-session"],
    queryFn: () => apiClient.getSession(),
  });
  const isAdmin = sessionData?.user.role === "ADMIN";

  const { data, isLoading } = useQuery({
    queryKey: ["runbooks"],
    queryFn: () => apiClient.listRunbooks(),
  });

  const mutation = useMutation({
    mutationFn: (vars: { id: string; action: "APPROVE" | "REJECT" | "EDIT"; steps?: string[] }) =>
      apiClient.updateRunbook(vars.id, { action: vars.action, steps: vars.steps }),
    onSuccess: (_, vars) => {
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["runbooks"] });
      notify({ title: `Runbook ${vars.action.toLowerCase()}d`, tone: "success" });
    },
  });

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">Runbooks</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Drafts generated from your agency&apos;s resolved tickets.{" "}
          {isAdmin
            ? "Approve, edit, or reject drafts before they guide future triage."
            : "Read-only view for resolvers."}
        </p>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Loading runbooks…</p>
      ) : !data?.items.length ? (
        <EmptyState
          title="No runbooks yet"
          description="As your team resolves recurring hard-tier tickets, draft runbooks will appear here for review."
        />
      ) : (
        <div className="space-y-4">
          {data.items.map((rb) => (
            <article
              key={rb.id}
              className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rule)] pb-3">
                <div>
                  <span className="text-[12px] text-[var(--text-muted)]">
                    {rb.service_name} · Source tickets: {rb.source_ticket_ids.join(", ")}
                  </span>
                  <h2 className="text-[18px] font-semibold">{rb.title}</h2>
                </div>
                <Badge
                  tone={
                    rb.status === "APPROVED"
                      ? "success"
                      : rb.status === "REJECTED"
                        ? "danger"
                        : "warn"
                  }
                >
                  {rb.status}
                </Badge>
              </div>

              {editingId === rb.id ? (
                <div className="space-y-3">
                  <Textarea
                    label="Steps (one per line)"
                    rows={4}
                    value={editSteps}
                    onChange={(e) => setEditSteps(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        mutation.mutate({
                          id: rb.id,
                          action: "EDIT",
                          steps: editSteps.split("\n").filter(Boolean),
                        })
                      }
                    >
                      Save edits
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <h3 className="mb-1.5 text-[13px] font-semibold">Steps</h3>
                    <ol className="list-decimal space-y-1 pl-4 text-[13px] text-[var(--text-muted)]">
                      {rb.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <h3 className="mb-1.5 text-[13px] font-semibold text-[var(--danger)]">
                      Do not
                    </h3>
                    <ul className="list-disc space-y-1 pl-4 text-[13px] text-[var(--text-muted)]">
                      {rb.do_not.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="mb-1.5 text-[13px] font-semibold">
                      Failed hypotheses
                    </h3>
                    <ul className="list-disc space-y-1 pl-4 text-[13px] text-[var(--text-muted)]">
                      {rb.failed_hypotheses.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3 text-[13px] text-[var(--text-muted)] tabular-nums">
                <span>
                  Used {rb.usage_count} times · Tier drops: {rb.tier_drop_count}
                </span>
                {isAdmin && rb.status === "DRAFT" ? (
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => mutation.mutate({ id: rb.id, action: "APPROVE" })}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditingId(rb.id);
                        setEditSteps(rb.steps.join("\n"));
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => mutation.mutate({ id: rb.id, action: "REJECT" })}
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function RunbooksPage() {
  return (
    <RoleGuard section="runbooks">
      <RunbooksContent />
    </RoleGuard>
  );
}
