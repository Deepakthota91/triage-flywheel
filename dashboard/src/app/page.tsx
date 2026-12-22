import Link from "next/link";
import { CheckCircle2, ShieldCheck, Activity, GitBranch } from "lucide-react";
import { PublicShell } from "@/site/public-shell";
import { Badge } from "@/ui";

export default function LandingPage() {
  return (
    <PublicShell>
      <section className="py-12 lg:py-16">
        <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-5">
            <Badge tone="accent" showIcon={false}>
              Multi-Tenant Support Triage Engine
            </Badge>
            <h1 className="text-[32px] font-bold leading-[1.15] tracking-tight text-[var(--ink)] sm:text-[42px]">
              Claim-verified support triage built on your agency&apos;s active documents
            </h1>
            <p className="max-w-[60ch] text-[15px] leading-[1.6] text-[var(--text-muted)]">
              Route incoming customer tickets across Low, Moderate, and Hard tiers. Every automated
              answer is checked against non-expired tenant documents before delivery, while complex
              cases escalate with full diagnostic packets to your staff queue.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/signup"
                className="inline-flex h-9 items-center rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Create agency workspace
              </Link>
              <Link
                href="/docs"
                className="inline-flex h-9 items-center rounded-[6px] border border-[var(--rule)] bg-[var(--panel)] px-4 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--surface)]"
              >
                Explore API reference
              </Link>
            </div>
          </div>

          <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between border-b border-[var(--rule)] bg-[var(--surface)] px-4 py-2.5">
              <span className="text-[12px] font-semibold text-[var(--ink)]">
                Execution Pipeline Architecture
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                /v1/tickets
              </span>
            </div>
            <div className="divide-y divide-[var(--rule)] text-[13px]">
              <div className="flex items-start gap-3 px-4 py-3">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tier-low)]" strokeWidth={1.75} />
                <div>
                  <div className="font-semibold">Low Tier — Hybrid RAG + Claim Gate</div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Dense + BM25 retrieval filtered by tenant and expiry, verified with 60% quote overlap.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 px-4 py-3">
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tier-moderate)]" strokeWidth={1.75} />
                <div>
                  <div className="font-semibold">Moderate Tier — Bounded Read-Only Agent</div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    4-step LangGraph diagnosis with read-only telemetry, log sanitization, and guided questions.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 px-4 py-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tier-hard)]" strokeWidth={1.75} />
                <div>
                  <div className="font-semibold">Hard Tier — SLA Queue &amp; Signed Webhooks</div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    10-field escalation packet with editable draft, human approval, and per-tenant flywheel.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--rule)] py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight">
              Three-tier decision matrix
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              Every ticket is classified by complexity, sentiment, and deterministic safety overrides.
            </p>
          </div>
          <Link href="/how-it-works" className="text-[13px] font-medium text-[var(--accent)] hover:underline">
            View full workflow
          </Link>
        </div>

        <div className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] shadow-[var(--shadow-card)]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="border-b border-[var(--rule)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-4 py-2.5">Tier</th>
                <th scope="col" className="px-4 py-2.5">Execution Path</th>
                <th scope="col" className="px-4 py-2.5">Safety &amp; Grounding Guard</th>
                <th scope="col" className="px-4 py-2.5">Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)]">
              <tr>
                <td className="px-4 py-3 font-semibold"><Badge tone="accent" showIcon={false}>LOW</Badge></td>
                <td className="px-4 py-3 text-[var(--text-muted)]">Direct hybrid search over active, non-expired agency documents.</td>
                <td className="px-4 py-3">Cross-family claim check + 60% verbatim quote overlap.</td>
                <td className="px-4 py-3 font-medium">API &amp; <code>ticket.answered</code></td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold"><Badge tone="neutral" showIcon={false}>MODERATE</Badge></td>
                <td className="px-4 py-3 text-[var(--text-muted)]">LangGraph cyclic diagnosis with read-only telemetry and follow-up questions.</td>
                <td className="px-4 py-3">Max 4 rounds, 0 write tools, sanitized logs, claim gate.</td>
                <td className="px-4 py-3 font-medium">API or escalated if unverified</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold"><Badge tone="warn" showIcon={false}>HARD</Badge></td>
                <td className="px-4 py-3 text-[var(--text-muted)]">Immediate routing for P1 SLA, angry tone, repeat contacts, or gaps.</td>
                <td className="px-4 py-3">Human approval required on all remediation drafts.</td>
                <td className="px-4 py-3 font-medium">SLA Queue &amp; <code>ticket.resolved</code></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t border-[var(--rule)] py-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Row-level tenant isolation",
              body: "PostgreSQL RLS, TenantContext repositories, and pre-ANN vector filtering keep agency workspaces strictly isolated.",
            },
            {
              title: "Expiry enforcement",
              body: "Documents past their valid-until timestamp are excluded at query time and flagged in the dashboard.",
            },
            {
              title: "Hashed keys & signed webhooks",
              body: "API keys are shown once and stored as SHA-256 hashes; webhooks carry HMAC-SHA256 signatures.",
            },
            {
              title: "Per-tenant learning flywheel",
              body: "Repeated human resolutions cluster into runbook drafts that require administrator approval before indexing.",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="space-y-1.5 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" strokeWidth={1.75} />
                <span>{card.title}</span>
              </div>
              <p className="text-[12.5px] leading-[1.5] text-[var(--text-muted)]">
                {card.body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
