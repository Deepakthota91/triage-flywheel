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
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/ui";

export default function OverviewPage() {
  const [range, setRange] = React.useState("30d");
  const [service, setService] = React.useState("ALL");
  const [tableView, setTableView] = React.useState(false);

  const { data: servicesData } = useQuery({
    queryKey: ["services"],
    queryFn: () => apiClient.listServices(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["overview-stats", range, service],
    queryFn: () => apiClient.getOverviewStats({ range, service }),
  });

  const serviceOptions = [
    { value: "ALL", label: "All services" },
    ...(servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []),
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Overview</h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Ticket volume, resolution tiers, SLA compliance, and sentiment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-40">
            <Select
              label="Date range"
              value={range}
              onValueChange={setRange}
              options={[
                { value: "today", label: "Today" },
                { value: "7d", label: "Last 7 days" },
                { value: "30d", label: "Last 30 days" },
              ]}
            />
          </div>
          <div className="w-48">
            <Select
              label="Service"
              value={service}
              onValueChange={setService}
              options={serviceOptions}
            />
          </div>
        </div>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">
          Loading statistics…
        </p>
      ) : isError || !data ? (
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
          <p className="text-[14px] text-[var(--danger)]">
            Unable to load overview statistics.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Compact row of key numbers (plain text figures, not decorative tiles) */}
          <section aria-label="Key ticket metrics">
            <dl className="grid grid-cols-2 gap-y-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)] py-4 sm:grid-cols-3 sm:divide-y-0 sm:divide-x lg:grid-cols-6">
              <div className="px-4 first:pl-0">
                <dt className="text-[13px] text-[var(--text-muted)]">Raised</dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.raised)}
                </dd>
              </div>
              <div className="px-4">
                <dt className="text-[13px] text-[var(--text-muted)]">
                  Auto-resolved
                </dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.auto_resolved)}
                  <span className="ml-1.5 text-[13px] font-normal text-[var(--text-muted)]">
                    ({formatPercent(data.deflection_rate)})
                  </span>
                </dd>
              </div>
              <div className="px-4">
                <dt className="text-[13px] text-[var(--text-muted)]">
                  Human-resolved
                </dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.human_resolved)}
                </dd>
              </div>
              <div className="px-4">
                <dt className="text-[13px] text-[var(--text-muted)]">Open</dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.open)}
                </dd>
              </div>
              <div className="px-4">
                <dt className="text-[13px] text-[var(--text-muted)]">
                  Escalated
                </dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.escalated)}
                </dd>
              </div>
              <div className="px-4">
                <dt className="text-[13px] text-[var(--text-muted)]">
                  Unresolved
                </dt>
                <dd className="mt-1 text-[24px] font-semibold tabular-nums">
                  {formatNumber(data.unresolved)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Stacked by tier over time */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-semibold">
                  Tickets by tier over time
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Daily ticket count split by Low, Moderate, and Hard triage
                  tier.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTableView((v) => !v)}
              >
                {tableView ? "Show chart" : "Table view"}
              </Button>
            </div>

            {tableView ? (
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Date</TableHeaderCell>
                      <TableHeaderCell>Low</TableHeaderCell>
                      <TableHeaderCell>Moderate</TableHeaderCell>
                      <TableHeaderCell>Hard</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody className="tabular-nums">
                    {data.series_by_day.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell>{row.date}</TableCell>
                        <TableCell>{row.low}</TableCell>
                        <TableCell>{row.moderate}</TableCell>
                        <TableCell>{row.hard}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--bg)] p-4">
                <div className="mb-3 flex flex-wrap gap-4 text-[13px]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tier-low)]" />
                    Low
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tier-moderate)]" />
                    Moderate
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--tier-hard)]" />
                    Hard
                  </span>
                </div>
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.series_by_day}>
                      <CartesianGrid stroke="var(--rule)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 12, fill: "var(--text-muted)" }}
                        tickFormatter={(v: string) => v.slice(5)}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: "var(--text-muted)" }}
                        label={{
                          value: "Tickets",
                          angle: -90,
                          position: "insideLeft",
                          fill: "var(--text-muted)",
                          fontSize: 12,
                        }}
                      />
                      <Tooltip />
                      <Bar dataKey="low" name="Low" stackId="tier" fill="var(--tier-low)" />
                      <Bar dataKey="moderate" name="Moderate" stackId="tier" fill="var(--tier-moderate)" />
                      <Bar dataKey="hard" name="Hard" stackId="tier" fill="var(--tier-hard)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </section>

          {/* Funnel, Median resolution time, SLA & Sentiment */}
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4">
              <h2 className="text-[16px] font-semibold">Resolution funnel</h2>
              <dl className="divide-y divide-[var(--rule)] text-[14px] tabular-nums">
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Raised</dt>
                  <dd className="font-semibold">{formatNumber(data.raised)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Auto-resolved</dt>
                  <dd className="font-semibold">
                    {formatNumber(data.auto_resolved)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Escalated to queue</dt>
                  <dd className="font-semibold">{formatNumber(data.escalated)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Human-resolved</dt>
                  <dd className="font-semibold">
                    {formatNumber(data.human_resolved)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4">
              <h2 className="text-[16px] font-semibold">
                Median resolution time &amp; SLA
              </h2>
              <dl className="divide-y divide-[var(--rule)] text-[14px] tabular-nums">
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Low tier</dt>
                  <dd className="font-semibold">
                    {formatDurationSeconds(data.median_resolution_seconds.low)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Moderate tier</dt>
                  <dd className="font-semibold">
                    {formatDurationSeconds(data.median_resolution_seconds.moderate)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Hard tier (human)</dt>
                  <dd className="font-semibold">
                    {formatDurationSeconds(data.median_resolution_seconds.hard)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">SLA compliance</dt>
                  <dd className="font-semibold">
                    {formatPercent(data.sla_compliance_rate)} ({data.sla_breaches}{" "}
                    breaches)
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4">
              <h2 className="text-[16px] font-semibold">
                Sentiment &amp; quality signals
              </h2>
              <dl className="divide-y divide-[var(--rule)] text-[14px] tabular-nums">
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Positive / Neutral</dt>
                  <dd className="font-semibold">
                    {data.sentiment_counts.positive +
                      data.sentiment_counts.neutral}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Frustrated / Angry</dt>
                  <dd className="font-semibold">
                    {data.sentiment_counts.frustrated +
                      data.sentiment_counts.angry}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">
                    Negative feedback / reopen
                  </dt>
                  <dd className="font-semibold">
                    {formatPercent(data.reopen_rate)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[var(--text-muted)]">Cost per ticket</dt>
                  <dd className="font-semibold">
                    ${data.cost_per_ticket_usd.toFixed(3)}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
