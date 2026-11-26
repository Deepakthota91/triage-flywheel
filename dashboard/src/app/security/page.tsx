import { PublicShell } from "@/site/public-shell";

const controls = [
  {
    title: "Tenant isolation",
    body: "Every agency workspace is isolated across application queries, database row-level security policies, vector retrieval filters, file storage prefixes, and background jobs. Tenant identity is derived exclusively from the authenticated API key or staff session, never from request parameters.",
  },
  {
    title: "API key and credential handling",
    body: "API keys are displayed once at creation or rotation and stored only as cryptographic hashes. Staff passwords are hashed with argon2id, and dashboard sessions use HttpOnly, SameSite=Lax cookies with CSRF protection on state-changing requests.",
  },
  {
    title: "Document expiry enforcement",
    body: "Documents with a valid-until date past the current time are excluded from retrieval at query time. Expired policies are never cited in automated answers and trigger administrator alerts at 30 days, 7 days, and expiration.",
  },
  {
    title: "Data retention and deletion",
    body: "Ticket text retention defaults to 180 days and is configurable per agency. Personal data detected in ticket text is redacted before embedding. Agency administrators can schedule full tenant deletion from Settings, removing database rows, vectors, stored files, and caches.",
  },
  {
    title: "Responsible disclosure",
    body: "Report suspected security vulnerabilities to security@triage-flywheel.example with steps to reproduce. Do not test against other agencies' endpoints or attempt denial-of-service traffic.",
  },
];

export default function SecurityPage() {
  return (
    <PublicShell>
      <div className="max-w-[72ch] space-y-8 py-14">
        <header className="space-y-3 border-b border-[var(--rule)] pb-6">
          <h1 className="text-[32px] font-semibold tracking-tight">
            Security and data handling
          </h1>
          <p className="text-[18px] text-[var(--text-muted)]">
            How agency documents, customer queries, and credentials are isolated
            and protected.
          </p>
        </header>

        <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
          {controls.map((item) => (
            <section key={item.title} className="space-y-2 py-6">
              <h2 className="text-[18px] font-semibold">{item.title}</h2>
              <p className="text-[15px] text-[var(--text-muted)]">{item.body}</p>
            </section>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
