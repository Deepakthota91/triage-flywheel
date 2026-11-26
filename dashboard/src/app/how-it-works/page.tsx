import Link from "next/link";
import { PublicShell } from "@/site/public-shell";

export default function HowItWorksPage() {
  return (
    <PublicShell>
      <div className="max-w-[72ch] space-y-10 py-14">
        <header className="space-y-3 border-b border-[var(--rule)] pb-6">
          <h1 className="text-[32px] font-semibold tracking-tight">
            How it works
          </h1>
          <p className="text-[18px] text-[var(--text-muted)]">
            From uploading your service documents to delivering verified answers
            and routing edge cases to your team.
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-[24px] font-semibold">
            Your agency&apos;s documents only
          </h2>
          <p className="text-[16px] text-[var(--text-muted)]">
            When a customer question arrives through the API, retrieval searches
            strictly inside your agency&apos;s workspace and detected service.
            Documents marked expired are excluded before ranking. Every factual
            statement in a draft answer is checked against retrieved source
            chunks. If a claim cannot be verified, the engine escalates the
            ticket to your human queue instead of guessing.
          </p>
        </section>

        <ol className="space-y-6 border-t border-[var(--rule)] pt-8">
          <li className="space-y-1.5">
            <h3 className="text-[18px] font-semibold">
              1. Upload and tag by service
            </h3>
            <p className="text-[15px] text-[var(--text-muted)]">
              Upload text-based PDFs, DOCX, Markdown, HTML, or FAQ CSVs. Assign
              each document to a service and set an optional expiration date.
              Uploaded files move through scanning, parsing, chunking, and
              indexing with live status feedback.
            </p>
          </li>
          <li className="space-y-1.5">
            <h3 className="text-[18px] font-semibold">
              2. Classify and retrieve
            </h3>
            <p className="text-[15px] text-[var(--text-muted)]">
              Incoming tickets are triaged into Low, Moderate, or Hard tiers.
              Low-tier questions are answered directly from indexed chunks.
              Moderate-tier questions can ask the customer a clarifying question
              or query a read-only status endpoint you configure.
            </p>
          </li>
          <li className="space-y-1.5">
            <h3 className="text-[18px] font-semibold">
              3. Verify every claim
            </h3>
            <p className="text-[15px] text-[var(--text-muted)]">
              Before an automated reply is returned, each claim is paired with a
              verbatim quote from your documents. Unverified claims block
              auto-resolution and create a coverage gap entry so your team knows
              which policy to add.
            </p>
          </li>
          <li className="space-y-1.5">
            <h3 className="text-[18px] font-semibold">
              4. Hand off to your staff
            </h3>
            <p className="text-[15px] text-[var(--text-muted)]">
              Hard-tier tickets land in your agency&apos;s SLA-sorted queue
              with an editable draft marked for human approval. When a resolver
              submits a reply, your application receives a signed webhook event.
            </p>
          </li>
        </ol>

        <div className="flex flex-wrap gap-3 border-t border-[var(--rule)] pt-6">
          <Link
            href="/signup"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Get your API key
          </Link>
          <Link
            href="/docs"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            Read API docs
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
