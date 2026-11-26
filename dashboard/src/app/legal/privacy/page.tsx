import { PublicShell } from "@/site/public-shell";
import { messages } from "@/lib/i18n/messages";

export default function PrivacyPage() {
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
          Privacy and data retention
        </h1>
        <section className="space-y-2">
          <h2 className="text-[18px] font-semibold">1. Customer identifiers</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Agencies submit an opaque customer_ref identifier. Personal data
            detected in ticket text is redacted before embedding and before
            resolutions are stored in the per-agency flywheel.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-[18px] font-semibold">2. Retention and deletion</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Ticket content is retained for the configured retention period
            (default 180 days). Administrators can trigger full workspace
            deletion from Settings, removing database records, vectors, and
            stored files. Encrypted backups age out on their standard cycle.
          </p>
        </section>
      </div>
    </PublicShell>
  );
}
