import Link from "next/link";
import { PublicShell } from "@/site/public-shell";
import { HeroExample } from "@/site/hero-example";

export default function LandingPage() {
  return (
    <PublicShell>
      <section className="py-14 sm:py-20">
        <div className="max-w-[70ch] space-y-5">
          <h1 className="text-[36px] font-semibold leading-[1.15] tracking-tight text-[var(--ink)] sm:text-[48px]">
            Grounded customer support from your agency&apos;s own documents
          </h1>
          <p className="text-[18px] leading-[1.55] text-[var(--text-muted)]">
            Connect your support channels to an API that answers questions only
            from your active policies, checks every claim against source text,
            and routes unresolved cases to your own staff queue.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/signup"
              className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Get your API key
            </Link>
            <Link
              href="/docs"
              className="inline-flex h-10 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
            >
              Read API docs
            </Link>
          </div>
        </div>

        <HeroExample />
      </section>

      <section className="border-t border-[var(--rule)] py-14">
        <div className="max-w-[68ch] space-y-3">
          <h2 className="text-[24px] font-semibold tracking-tight">
            Three tiers, one rule: verify before answering
          </h2>
          <p className="text-[16px] text-[var(--text-muted)]">
            Every incoming question is classified by complexity. If the engine
            cannot verify every claim in its draft against your active
            documents, it does not guess.
          </p>
        </div>

        <div className="mt-8 overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)]">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--rule)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-4 py-3">Tier</th>
                <th scope="col" className="px-4 py-3">How it is handled</th>
                <th scope="col" className="px-4 py-3">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)]">
              <tr>
                <td className="px-4 py-3.5 font-semibold">Low</td>
                <td className="px-4 py-3.5 text-[var(--text-muted)]">
                  Direct search across your agency&apos;s indexed, non-expired
                  documents.
                </td>
                <td className="px-4 py-3.5">
                  Cited answer returned via API or webhook.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3.5 font-semibold">Moderate</td>
                <td className="px-4 py-3.5 text-[var(--text-muted)]">
                  Guided follow-up questions and optional read-only lookups
                  against your configured status endpoint.
                </td>
                <td className="px-4 py-3.5">
                  Verified answer, or escalation if evidence stays incomplete.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3.5 font-semibold">Hard</td>
                <td className="px-4 py-3.5 text-[var(--text-muted)]">
                  No matching policy, expired guidance, or customer request for
                  a person.
                </td>
                <td className="px-4 py-3.5">
                  Routed to your staff queue with context and an editable draft.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t border-[var(--rule)] py-14">
        <div className="max-w-[68ch] space-y-3">
          <h2 className="text-[24px] font-semibold tracking-tight">
            How it works
          </h2>
          <p className="text-[16px] text-[var(--text-muted)]">
            Designed so an agency administrator can go from sign-up to a first
            answered test query in under ten minutes.
          </p>
        </div>

        <ol className="mt-8 grid gap-6 border-t border-[var(--rule)] pt-8 sm:grid-cols-2 lg:grid-cols-4">
          <li className="space-y-2">
            <span className="text-[13px] font-semibold text-[var(--accent)]">
              1
            </span>
            <h3 className="text-[16px] font-semibold">
              Upload your service documents
            </h3>
            <p className="text-[14px] text-[var(--text-muted)]">
              Add policies, guides, and FAQs by service, with optional
              expiration dates.
            </p>
          </li>
          <li className="space-y-2">
            <span className="text-[13px] font-semibold text-[var(--accent)]">
              2
            </span>
            <h3 className="text-[16px] font-semibold">
              Send customer questions
            </h3>
            <p className="text-[14px] text-[var(--text-muted)]">
              Post tickets from your web portal, chat widget, or email intake
              using your API key.
            </p>
          </li>
          <li className="space-y-2">
            <span className="text-[13px] font-semibold text-[var(--accent)]">
              3
            </span>
            <h3 className="text-[16px] font-semibold">
              Deliver verified answers
            </h3>
            <p className="text-[14px] text-[var(--text-muted)]">
              Every automated reply is checked against your current chunks and
              returned with citations.
            </p>
          </li>
          <li className="space-y-2">
            <span className="text-[13px] font-semibold text-[var(--accent)]">
              4
            </span>
            <h3 className="text-[16px] font-semibold">
              Resolve escalations in your queue
            </h3>
            <p className="text-[14px] text-[var(--text-muted)]">
              Staff claim SLA-ordered tickets, edit drafts, and send signed
              replies back to your channel.
            </p>
          </li>
        </ol>
      </section>

      <section className="border-t border-[var(--rule)] py-14">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="text-[24px] font-semibold tracking-tight">
              Tenant isolation and document control
            </h2>
            <p className="max-w-[56ch] text-[16px] text-[var(--text-muted)]">
              Each agency operates in its own isolated workspace. One
              agency&apos;s documents, tickets, and runbooks are never visible
              to another.
            </p>
            <div className="pt-2">
              <Link
                href="/security"
                className="text-[14px] font-medium text-[var(--accent)] hover:underline"
              >
                Read the security overview
              </Link>
            </div>
          </div>

          <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[14px]">
            <li className="py-3">
              <span className="font-medium text-[var(--ink)]">
                Agency-only grounding:
              </span>{" "}
              <span className="text-[var(--text-muted)]">
                Retrieval filters by your agency and service before ranking.
              </span>
            </li>
            <li className="py-3">
              <span className="font-medium text-[var(--ink)]">
                Expired policy exclusion:
              </span>{" "}
              <span className="text-[var(--text-muted)]">
                Documents past their valid-until date are excluded at query
                time.
              </span>
            </li>
            <li className="py-3">
              <span className="font-medium text-[var(--ink)]">
                Hashed API keys:
              </span>{" "}
              <span className="text-[var(--text-muted)]">
                Full keys are shown once at creation and stored only as hashes.
              </span>
            </li>
            <li className="py-3">
              <span className="font-medium text-[var(--ink)]">
                Full data deletion:
              </span>{" "}
              <span className="text-[var(--text-muted)]">
                Administrators can delete all agency records, files, and
                vectors on request.
              </span>
            </li>
          </ul>
        </div>
      </section>
    </PublicShell>
  );
}
