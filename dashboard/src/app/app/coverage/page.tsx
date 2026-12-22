"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import {
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/ui";

export default function CoveragePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-gaps"],
    queryFn: () => apiClient.listCoverageGaps(),
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Coverage gaps</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Redacted queries that failed grounding or escalated for missing policy evidence.
          </p>
        </div>
        <Link
          href="/app/knowledge"
          className="inline-flex h-8 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          Add document
        </Link>
      </header>

      {isLoading ? (
        <p className="text-[13px] text-[var(--text-muted)]">Loading coverage gaps…</p>
      ) : !data?.items.length ? (
        <EmptyState
          title="No coverage gaps logged"
          description="Questions that fail claim verification will appear here so admins know what documentation to add."
        />
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Ticket</TableHeaderCell>
                <TableHeaderCell>Redacted query</TableHeaderCell>
                <TableHeaderCell>Reason</TableHeaderCell>
                <TableHeaderCell>Logged</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((gap) => (
                <TableRow key={gap.id}>
                  <TableCell className="font-mono text-[12px]">{gap.ticket_id}</TableCell>
                  <TableCell className="font-medium">{gap.query}</TableCell>
                  <TableCell className="text-[var(--text-muted)]">{gap.reason}</TableCell>
                  <TableCell className="tabular-nums text-[12px] text-[var(--text-muted)]">
                    {formatDateTime(gap.created_at)}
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
