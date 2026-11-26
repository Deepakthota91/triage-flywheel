import Link from "next/link";

export default function LandingPage() {
  return (
    <div>
      <section className="card" style={{ padding: 32 }}>
        <h1 style={{ marginTop: 0, fontSize: 32 }}>
          Autonomous Tiered Incident Triage &amp; Knowledge Flywheel
        </h1>
        <p style={{ color: "#94a3b8", maxWidth: 720 }}>
          Route incoming customer tickets to the cheapest safe path—Single-Shot Grounded RAG
          (Low), Read-Only Diagnostic Agent Loop (Moderate), or Human-in-the-Loop Escalation
          (Hard)—with strict per-tenant isolation and verified runbook learning.
        </p>
        <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
          <Link href="/signup" className="btn">
            Get API Key
          </Link>
          <Link href="/docs" className="btn btn-secondary">
            Read API Docs
          </Link>
          <Link href="/dashboard" className="btn btn-secondary">
            Open Agency Dashboard
          </Link>
        </div>
      </section>

      <div className="grid">
        <div className="card">
          <h3>Low Tier: Grounded RAG</h3>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>
            Hybrid vector + keyword search over your agency&apos;s non-expired documents with
            60% quote-overlap claim verification.
          </p>
        </div>
        <div className="card">
          <h3>Moderate Tier: Agent Loop</h3>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>
            Bounded LangGraph diagnostic loop with read-only tools, stage-scoped memory, and
            automatic plateau escalation.
          </p>
        </div>
        <div className="card">
          <h3>Hard Tier &amp; Flywheel</h3>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>
            Complete 10-field HITL packets delivered to your staff queue with signed webhooks
            and admin-approved runbook promotion.
          </p>
        </div>
      </div>
    </div>
  );
}
