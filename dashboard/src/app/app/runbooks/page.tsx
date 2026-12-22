"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { RoleGuard } from "@/dashboard/role-guard";
import { Badge, Button, EmptyState, useToast } from "@/ui";

function RunbooksContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const { data: sessionData } = useQuery({
    queryKey: ["auth-session"],
    queryFn: () => apiClient.getSession(),
  });
  const isAdmin = sessionData?.user.role === "ADMIN";

  const { data, isLoading } = useQuery({
    queryKey: ["runbooks"],
    queryFn: () => apiClient.listRunbooks(),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.approveRunbook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["runbooks"] });
      notify({ title: "Runbook approved", tone: "success" });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => apiClient.rejectRunbook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["runbooks"] });
      notify({ title: "Runbook rejected" });
    },
  });

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[20px] font-semibold tracking-tight">Runbooks</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Per-tenant runbook drafts clustered from resolved tickets.{" "}
          {isAdmin ? "Approve drafts to index them into retrieval." : "Read-only view."}
        </p>
      </header>

      {isLoading ? (
        <p className="text-[13px] text-[var(--text-muted)]">Loading runbooks…</p>
      ) : !data?.items.length ? (
        <EmptyState
          title="No runbooks drafted yet"
          description="Repeated effective resolutions in your agency's queue will generate runbook drafts here."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.items.map((rb) => (
            <article
              key={rb.id}
              className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--rule)] pb-2.5">
                <h2 className="text-[15px] font-semibold">{rb.title}</h2>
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
              <ol className="list-decimal space-y-1 pl-4 text-[13px] text-[var(--text-muted)]">
                {(rb.steps ?? []).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {isAdmin && rb.status === "DRAFT" ? (
                <div className="flex gap-2 border-t border-[var(--rule)] pt-3">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => approveMutation.mutate(rb.id)}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => rejectMutation.mutate(rb.id)}
                  >
                    Reject
                  </Button>
                </div>
              ) : null}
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
