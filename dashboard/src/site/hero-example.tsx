"use client";

import * as React from "react";
import { CheckCircle2, ArrowUpRight } from "lucide-react";

export function HeroExample() {
  const [step, setStep] = React.useState<1 | 2>(1);

  React.useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setStep(2);
      return;
    }
    const timer = window.setTimeout(() => setStep(2), 450);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section
      aria-label="Example of grounded answers and human escalation"
      className="mt-10 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between border-b border-[var(--rule)] pb-3">
        <span className="text-[13px] font-semibold text-[var(--ink)]">
          Example
        </span>
        <span className="text-[13px] text-[var(--text-muted)]">
          Illustrative sample using fictional municipal policy documents
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--bg)] p-4">
          <div className="text-[13px] font-semibold text-[var(--text-muted)]">
            Customer questions
          </div>
          <div className="space-y-2 border-b border-[var(--rule)] pb-4">
            <p className="text-[14px] font-medium text-[var(--ink)]">
              Question 1
            </p>
            <p className="text-[15px] text-[var(--ink)]">
              &ldquo;Can I waive the late fee on my municipal water bill?&rdquo;
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-[14px] font-medium text-[var(--ink)]">
              Question 2
            </p>
            <p className="text-[15px] text-[var(--ink)]">
              &ldquo;My meter was replaced Tuesday and my bill doubled.&rdquo;
            </p>
          </div>
        </div>

        <div
          className={`space-y-4 rounded-[var(--radius-table)] border bg-[var(--bg)] p-4 transition-colors duration-300 ${
            step === 2 ? "border-[var(--accent)]" : "border-[var(--rule)]"
          }`}
        >
          <div className="text-[13px] font-semibold text-[var(--text-muted)]">
            Engine output
          </div>

          <div className="space-y-2 border-b border-[var(--rule)] pb-4">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--success)]">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Verified against your documents</span>
            </div>
            <p className="text-[14px] text-[var(--ink)]">
              One courtesy late-fee waiver is permitted per rolling 12-month
              cycle for accounts in good standing.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-[12px] text-[var(--text-muted)]">
              <span className="rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] px-2 py-0.5">
                Billing Policy, Section 4.2
              </span>
              <span className="rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] px-2 py-0.5">
                Fee Schedule 2026
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--warn)]">
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Sent to your team</span>
            </div>
            <p className="text-[14px] text-[var(--text-muted)]">
              No active agency document covers post-replacement meter reading
              discrepancies. Ticket routed to your human queue with draft notes.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
