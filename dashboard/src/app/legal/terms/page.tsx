import { PublicShell } from "@/site/public-shell";
import { messages } from "@/lib/i18n/messages";

export default function TermsPage() {
  return (
    <PublicShell>
      <div className="max-w-[72ch] space-y-6 py-14">
        <div
          role="note"
          className="rounded-[var(--radius-table)] border border-[var(--warn)] bg-[var(--warn-bg)] px-4 py-3 text-[14px] font-medium text-[var(--warn)]"
        >
          {messages.legal.templateBanner}
        </div>
        <h1 className="text-[32px] font-semibold tracking-tight">
          Terms of service
        </h1>
        <p className="text-[15px] text-[var(--text-muted)]">
          These terms govern agency use of the triage-flywheel platform, API, and
          staff dashboard.
        </p>
        <section className="space-y-2">
          <h2 className="text-[18px] font-semibold">1. Agency responsibilities</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Agencies are responsible for the accuracy and legal validity of
            uploaded documents, setting appropriate valid-until dates, and
            reviewing escalated tickets in their human queue.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-[18px] font-semibold">2. Acceptable use and quotas</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Free-tier workspaces are subject to published document, ticket, and
            request-rate limits. Automated scraping or cross-tenant probing is
            prohibited.
          </p>
        </section>
      </div>
    </PublicShell>
  );
}
