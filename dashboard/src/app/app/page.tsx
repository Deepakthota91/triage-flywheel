"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiClient } from "@/lib/api/client";
import {
  formatDurationSeconds,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/ui";

export default function OverviewPage() {
  const [tableView, setTableView] = React.useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["overview-stats"],
    queryFn: () => apiClient.getOverviewStats(),
  });

  if (isLoading) {
    return <p className="text-[13px] text-[var(--text-muted)]">Loading analytics…</p>;
  }

  if (isError || !data) {
    return (
      <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6">
        <p className="text-[13px] text-[var(--danger)]">
          Unable to load overview statistics from FastAPI.
        </p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const tierChartData = [
    { tier: "Low", count: data.raised.by_tier.LOW },
    { tier: "Moderate", count: data.raised.by_tier.MODERATE },
    { tier: "Hard", count: data.raised.by_tier.HARD },
    { tier: "Unassigned", count: data.raised.by_tier.UNASSIGNED },
  ];

  const kpis = [
    {
      label: "Tickets raised",
      value: formatNumber(data.raised.total),
      sub: `${data.raised.by_tier.LOW}L / ${data.raised.by_tier.MODERATE}M / ${data.raised.by_tier.HARD}H`,
    },
    {
      label: "Auto-resolved",
      value: formatNumber(data.auto_resolved),
      sub: `${formatPercent(data.deflection_rate)} deflection`,
    },
    {
      label: "Human-resolved",
      value: formatNumber(data.human_resolved),
      sub: `${formatDurationSeconds(data.mttr_seconds.human)} avg MTTR`,
    },
    {
      label: "Open queue",
      value: formatNumber(data.open.total),
      sub: `${data.open.by_state.IN_HUMAN_QUEUE} queued · ${data.open.by_state.CLAIMED} claimed`,
    },
    {
      label: "Escalated",
      value: formatNumber(data.escalated.total),
      sub: `${formatPercent(data.reopen_negative_feedback_rate)} neg feedback`,
    },
    {
      label: "SLA compliance",
      value: formatPercent(data.sla_compliance.rate),
      sub: `${data.sla_compliance.breaches} breaches · $${data.cost_per_ticket_usd.toFixed(4)}/tkt`,
    },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Analytics Overview</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Live database metrics across ticket routing, deflection, SLA, and sentiment.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          Refresh
        </Button>
      </header>

      {/* Compact Enterprise KPI Cards */}
      <section aria-label="Key performance indicators" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-3.5 shadow-[var(--shadow-card)]"
          >
            <div className="text-[12px] font-medium text-[var(--text-muted)]">{kpi.label}</div>
            <div className="mt-1 text-[22px] font-bold tracking-tight tabular-nums text-[var(--ink)]">
              {kpi.value}
            </div>
            <div className="mt-1 truncate text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {kpi.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Multi-panel analytics workspace */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold">Tickets by triage tier</h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                Distribution across Low, Moderate, Hard, and Unassigned.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setTableView((v) => !v)}>
              {tableView ? "Chart view" : "Table view"}
            </Button>
          </div>

          {tableView ? (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Tier</TableHeaderCell>
                    <TableHeaderCell>Tickets</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody className="tabular-nums">
                  {tierChartData.map((row) => (
                    <TableRow key={row.tier}>
                      <TableCell className="font-medium">{row.tier}</TableCell>
                      <TableCell>{row.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tierChartData}>
                  <CartesianGrid stroke="var(--rule)" vertical={false} />
                  <XAxis dataKey="tier" tick={{ fontSize: 12, fill: "var(--text-muted)" }} />
                  <YAxis tick={{ fontSize: 12, fill: "var(--text-muted)" }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Tickets" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <div className="grid gap-4">
          <section className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]">
            <h2 className="mb-2 text-[14px] font-semibold">Open ticket state breakdown</h2>
            <dl className="divide-y divide-[var(--rule)] text-[13px] tabular-nums">
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">Automation running</dt>
                <dd className="font-semibold">{data.open.by_state.AUTOMATION_RUNNING}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">Waiting client</dt>
                <dd className="font-semibold">{data.open.by_state.WAITING_CLIENT}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">In human queue</dt>
                <dd className="font-semibold">{data.open.by_state.IN_HUMAN_QUEUE}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">Claimed by staff</dt>
                <dd className="font-semibold">{data.open.by_state.CLAIMED}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]">
            <h2 className="mb-2 text-[14px] font-semibold">Resolution time &amp; sentiment</h2>
            <dl className="divide-y divide-[var(--rule)] text-[13px] tabular-nums">
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">MTTR (overall / auto / human)</dt>
                <dd className="font-semibold">
                  {formatDurationSeconds(data.mttr_seconds.overall)} /{" "}
                  {formatDurationSeconds(data.mttr_seconds.auto)} /{" "}
                  {formatDurationSeconds(data.mttr_seconds.human)}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">Intake sentiment (+ / ~ / -)</dt>
                <dd className="font-semibold">
                  {data.sentiment.distribution.POSITIVE} / {data.sentiment.distribution.NEUTRAL} /{" "}
                  {data.sentiment.distribution.NEGATIVE}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--text-muted)]">Total LLM spend</dt>
                <dd className="font-semibold">${data.total_cost_usd.toFixed(4)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
