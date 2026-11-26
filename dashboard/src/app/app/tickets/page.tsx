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
  const [page, setPage] = React.useState(1);
  const [tier, setTier] = React.useState("ALL");
  const [status, setStatus] = React.useState("ALL");
  const [service, setService] = React.useState("ALL");
  const [sentiment, setSentiment] = React.useState("ALL");
  const [search, setSearch] = React.useState("");

  const { data: servicesData } = useQuery({
    queryKey: ["services"],
    queryFn: () => apiClient.listServices(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tickets", page, tier, status, service, sentiment, search],
    queryFn: () =>
      apiClient.listTickets({
        page,
        page_size: 15,
        tier,
        status,
        service,
        sentiment,
        q: search,
      }),
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  function exportCsv() {
    if (!data?.items.length) return;
    const header = "id,external_id,service,tier,status,sentiment,created_at";
    const rows = data.items.map((t) =>
      [t.id, t.external_id, t.service_name, t.tier, t.status, t.sentiment, t.created_at]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tickets-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Tickets</h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Search and inspect customer tickets, claims, and resolution traces.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!data?.items.length}>
          Export CSV
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          label="Search"
          placeholder="Subject, ID, or customer ref"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Tier"
          value={tier}
          onValueChange={(v) => {
            setTier(v);
            setPage(1);
          }}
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
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All statuses" },
            { value: "AUTO_RESOLVED", label: "Auto-resolved" },
            { value: "HUMAN_RESOLVED", label: "Human-resolved" },
            { value: "IN_HUMAN_QUEUE", label: "In human queue" },
            { value: "CLAIMED", label: "Claimed" },
            { value: "WAITING_CLIENT", label: "Waiting client" },
            { value: "UNRESOLVED", label: "Unresolved" },
          ]}
        />
        <Select
          label="Service"
          value={service}
          onValueChange={(v) => {
            setService(v);
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All services" },
            ...(servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []),
          ]}
        />
        <Select
          label="Sentiment"
          value={sentiment}
          onValueChange={(v) => {
            setSentiment(v);
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All sentiments" },
            { value: "POSITIVE", label: "Positive" },
            { value: "NEUTRAL", label: "Neutral" },
            { value: "FRUSTRATED", label: "Frustrated" },
            { value: "ANGRY", label: "Angry" },
          ]}
        />
      </div>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Loading tickets…</p>
      ) : isError ? (
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
          <p className="text-[14px] text-[var(--danger)]">Unable to load tickets.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          title="No matching tickets"
          description="Clear or widen your search and filter criteria to see tickets."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setTier("ALL");
                setStatus("ALL");
                setService("ALL");
                setSentiment("ALL");
                setSearch("");
                setPage(1);
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>ID</TableHeaderCell>
                  <TableHeaderCell>Subject</TableHeaderCell>
                  <TableHeaderCell>Service</TableHeaderCell>
                  <TableHeaderCell>Tier</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Sentiment</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-mono text-[13px] whitespace-nowrap">
                      <Link
                        href={`/app/tickets/${t.id}`}
                        className="text-[var(--accent)] hover:underline"
                      >
                        {t.id}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[320px] font-medium">
                      <Link href={`/app/tickets/${t.id}`} className="hover:underline">
                        {t.subject}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{t.service_name}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          t.tier === "LOW"
                            ? "accent"
                            : t.tier === "MODERATE"
                              ? "neutral"
                              : "warn"
                        }
                        showIcon={false}
                      >
                        {t.tier}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          t.status === "AUTO_RESOLVED" || t.status === "HUMAN_RESOLVED"
                            ? "success"
                            : t.status === "UNRESOLVED"
                              ? "danger"
                              : "warn"
                        }
                      >
                        {t.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[13px] text-[var(--text-muted)]">
                      {t.sentiment}
                    </TableCell>
                    <TableCell className="tabular-nums text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                      {formatDateTime(t.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <div className="flex items-center justify-between text-[13px] text-[var(--text-muted)] tabular-nums">
            <span>
              Page {data.page} of {totalPages} ({data.total} tickets)
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
