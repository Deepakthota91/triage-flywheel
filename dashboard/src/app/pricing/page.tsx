import Link from "next/link";
import { PublicShell } from "@/site/public-shell";

const quotas = [
  { resource: "Documents per agency", limit: "200 documents", notes: "Text PDF, DOCX, Markdown, TXT, HTML, FAQ CSV" },
  { resource: "Indexed chunks", limit: "20,000 chunks", notes: "Typically 300–500 tokens per chunk" },
  { resource: "Maximum file size", limit: "20 MB per file", notes: "Upload rate limit: 60 uploads per hour" },
  { resource: "Monthly tickets", limit: "5,000 tickets / month", notes: "Over-quota requests return HTTP 429 with Retry-After" },
  { resource: "API rate limit", limit: "120 requests / minute", notes: "Enforced per API key and IP address" },
  { resource: "Staff accounts", limit: "25 seats", notes: "Admin, Resolver, and Viewer roles included" },
];

export default function PricingPage() {
  return (
    <PublicShell>
      <div className="max-w-[78ch] space-y-8 py-14">
        <header className="space-y-3 border-b border-[var(--rule)] pb-6">
          <h1 className="text-[32px] font-semibold tracking-tight">
            Free-tier quotas
          </h1>
          <p className="text-[18px] text-[var(--text-muted)]">
            Every agency starts on fixed free-tier limits with no billing setup
            or payment card required.
          </p>
        </header>

        <div className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)]">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--rule)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-4 py-3">Resource</th>
                <th scope="col" className="px-4 py-3">Free-tier quota</th>
                <th scope="col" className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)] tabular-nums">
              {quotas.map((q) => (
                <tr key={q.resource}>
                  <td className="px-4 py-3 font-medium">{q.resource}</td>
                  <td className="px-4 py-3 font-semibold">{q.limit}</td>
                  <td className="px-4 py-3 text-[var(--text-muted)]">{q.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pt-2">
          <Link
            href="/signup"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Get your API key
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
