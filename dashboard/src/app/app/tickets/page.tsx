"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/ui";

export default function TicketsPage() {
  const [tier, setTier] = React.useState("ALL");
  const [status, setStatus] = React.useState("ALL");
  const [search, setSearch] = React.useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tickets"],
    queryFn: () => apiClient.listTickets(),
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.items ?? []).filter((t) => {
      if (tier !== "ALL" && t.tier !== tier) return false;
      if (status !== "ALL" && t.status !== status) return false;
      if (q && !t.subject.toLowerCase().includes(q) && !t.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, tier, status, search]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Tickets</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Tenant-scoped ticket ledger with tier classification and resolution source.
          </p>
        </div>
        <a
          href="/api/v1/tickets/export.csv"
          className="inline-flex h-8 items-center rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--panel)] px-3 text-[13px] font-medium hover:bg-[var(--surface)]"
        >
          Export CSV
        </a>
      </header>

      <div className="grid gap-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-3 shadow-[var(--shadow-card)] sm:grid-cols-3">
        <Input
          label="Search"
          placeholder="Ticket ID or subject"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Tier"
          value={tier}
          onValueChange={setTier}
          options={[
            { value: "ALL", label: "All tiers" },
            { value: "LOW", label: "Low" },
            { value: "MODERATE", label: "Moderate" },
            { value: "HARD", label: "Hard" },
          ]}
        />
        <Select
          label="Status"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "ALL", label: "All statuses" },
            { value: "RESOLVED", label: "Resolved" },
            { value: "ESCALATED", label: "Escalated" },
            { value: "AWAITING_CLIENT", label: "Awaiting client" },
            { value: "OPEN", label: "Open" },
          ]}
        />
      </div>

      {isLoading ? (
        <p className="text-[13px] text-[var(--text-muted)]">Loading tickets…</p>
      ) : isError ? (
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6">
          <p className="text-[13px] text-[var(--danger)]">Unable to load tickets.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : !filtered.length ? (
        <EmptyState
          title="No tickets found"
          description="Submit a ticket via /v1/tickets or the Test Console, or clear your filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setTier("ALL");
                setStatus("ALL");
                setSearch("");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Subject</TableHeaderCell>
                <TableHeaderCell>Tier</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Source</TableHeaderCell>
                <TableHeaderCell>Created</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-[12px] whitespace-nowrap">
                    <Link
                      href={`/app/tickets/${t.id}`}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      {t.id}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[360px] font-medium">
                    <Link href={`/app/tickets/${t.id}`} className="hover:underline">
                      {t.subject}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        t.tier === "LOW" ? "accent" : t.tier === "HARD" ? "warn" : "neutral"
                      }
                      showIcon={false}
                    >
                      {t.tier ?? "PENDING"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge tone={t.status === "RESOLVED" ? "success" : "warn"}>
                      {t.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-[12px] text-[var(--text-muted)]">
                    {t.resolution_source ?? "—"}
                  </TableCell>
                  <TableCell className="tabular-nums text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                    {formatDateTime(t.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </div>
  );
}
