"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/ui";

export default function OperatorPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["operator-tenants"],
    queryFn: () => apiClient.listOperatorTenants(),
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { id: string; status: "ACTIVE" | "SUSPENDED" }) =>
      apiClient.toggleTenantStatus(vars.id, vars.status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["operator-tenants"] });
    },
  });

  return (
    <main id="main-content" className="mx-auto max-w-[1040px] space-y-6 px-6 py-10">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">
          Platform operator console
        </h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Tenant health, quota usage, ingestion backlog, and suspension controls.
          Ticket and document contents are not accessible from this view.
        </p>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Loading tenants…</p>
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Agency</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Docs</TableHeaderCell>
                <TableHeaderCell>Tickets (month)</TableHeaderCell>
                <TableHeaderCell>Backlog</TableHeaderCell>
                <TableHeaderCell>Webhook fail rate</TableHeaderCell>
                <TableHeaderCell>Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody className="tabular-nums">
              {(data?.items ?? []).map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell>
                    <Badge tone={t.status === "ACTIVE" ? "success" : "danger"}>
                      {t.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {t.docs_used} / {t.docs_limit}
                  </TableCell>
                  <TableCell>
                    {t.tickets_month} / {t.tickets_limit}
                  </TableCell>
                  <TableCell>{t.ingestion_backlog}</TableCell>
                  <TableCell>{(t.webhook_failure_rate * 100).toFixed(1)}%</TableCell>
                  <TableCell>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        toggleMutation.mutate({
                          id: t.id,
                          status: t.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                        })
                      }
                    >
                      {t.status === "ACTIVE" ? "Suspend" : "Activate"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </main>
  );
}
