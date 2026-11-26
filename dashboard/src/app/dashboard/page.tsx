"use client";

import { useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

type OverviewStats = {
  raised: { total: number; by_tier: Record<string, number> };
  auto_resolved: number;
  human_resolved: number;
  deflection_rate: number;
  cost_per_ticket_usd: number;
};

type FlywheelMetrics = {
  total_resolutions: number;
  effective_resolutions: number;
  clusters: number;
  draft_runbooks: number;
  approved_runbooks: number;
  knowledge_transfer_rate: number;
};

export default function DashboardPage() {
  const [apiKey, setApiKey] = useState("dev-triage-key");
  const [tab, setTab] = useState<
    "overview" | "tickets" | "queue" | "kb" | "runbooks" | "console"
  >("overview");
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [flywheel, setFlywheel] = useState<FlywheelMetrics | null>(null);
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [selectedTicket, setSelectedTicket] = useState<Record<string, unknown> | null>(null);
  const [sseEvents, setSseEvents] = useState<string[]>([]);
  const [escalations, setEscalations] = useState<Array<Record<string, unknown>>>([]);
  const [docs, setDocs] = useState<Array<Record<string, unknown>>>([]);
  const [runbooks, setRunbooks] = useState<Array<Record<string, unknown>>>([]);
  const [testSubject, setTestSubject] = useState("");
  const [testBody, setTestBody] = useState("");
  const [testResp, setTestResp] = useState<string>("");

  function authHeaders(): Record<string, string> {
    return apiKey ? { "X-API-Key": apiKey } : {};
  }

  async function refreshAll() {
    const opts: RequestInit = { headers: authHeaders(), credentials: "include" };

    const [sRes, fwRes, tRes, eRes, dRes, rRes] = await Promise.all([
      fetch(`${API_BASE}/v1/stats/overview`, opts).catch(() => null),
      fetch(`${API_BASE}/metrics/flywheel`, opts).catch(() => null),
      fetch(`${API_BASE}/tickets`, opts).catch(() => null),
      fetch(`${API_BASE}/escalations`, opts).catch(() => null),
      fetch(`${API_BASE}/v1/documents`, opts).catch(() => null),
      fetch(`${API_BASE}/runbooks`, opts).catch(() => null),
    ]);
    if (sRes && sRes.ok) setStats(await sRes.json());
    if (fwRes && fwRes.ok) setFlywheel(await fwRes.json());
    if (tRes && tRes.ok) setTickets((await tRes.json()).items || []);
    if (eRes && eRes.ok) setEscalations((await eRes.json()).items || []);
    if (dRes && dRes.ok) setDocs((await dRes.json()).items || []);
    if (rRes && rRes.ok) setRunbooks((await rRes.json()).items || []);
  }

  async function inspectTicket(ticketId: string) {
    setSseEvents([]);
    const res = await fetch(`${API_BASE}/tickets/${ticketId}`, {
      headers: authHeaders(),
      credentials: "include",
    });
    if (res.ok) setSelectedTicket(await res.json());

    const sseRes = await fetch(`${API_BASE}/tickets/${ticketId}/events`, {
      headers: authHeaders(),
      credentials: "include",
    });
    if (sseRes.ok) {
      const text = await sseRes.text();
      setSseEvents(text.split("\n\n").filter(Boolean));
    }
  }

  async function claimEscalation(escId: string) {
    await fetch(`${API_BASE}/escalations/${escId}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      credentials: "include",
      body: JSON.stringify({ engineer: "l2-engineer" }),
    });
    await refreshAll();
  }

  async function resolveEscalation(escId: string) {
    await fetch(`${API_BASE}/escalations/${escId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      credentials: "include",
      body: JSON.stringify({
        root_cause: "Verified via HITL console",
        fix_steps: ["Applied safe human-approved remediation"],
        category: "incident",
      }),
    });
    await refreshAll();
  }

  async function reviewRunbook(rbId: string, action: "approve" | "reject") {
    await fetch(`${API_BASE}/runbooks/${rbId}/${action}`, {
      method: "POST",
      headers: authHeaders(),
      credentials: "include",
    });
    await refreshAll();
  }

  async function sendTestQuery(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/tickets`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      credentials: "include",
      body: JSON.stringify({ subject: testSubject, body: testBody }),
    });
    setTestResp(JSON.stringify(await res.json(), null, 2));
    await refreshAll();
  }

  return (
    <div>
      <div className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <input
          placeholder="X-API-Key (dev-triage-key or tf_live_...)"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          style={{ marginBottom: 0 }}
        />
        <button className="btn" type="button" onClick={refreshAll}>
          Load Data
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {(["overview", "tickets", "queue", "kb", "runbooks", "console"] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`btn ${tab === t ? "" : "btn-secondary"}`}
            onClick={() => setTab(t)}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div>
          <div className="grid">
            <div className="card">
              <div>Raised</div>
              <h2>{stats?.raised.total ?? 0}</h2>
            </div>
            <div className="card">
              <div>Auto-Resolved</div>
              <h2>{stats?.auto_resolved ?? 0}</h2>
            </div>
            <div className="card">
              <div>Deflection Rate</div>
              <h2>{((stats?.deflection_rate ?? 0) * 100).toFixed(1)}%</h2>
            </div>
            <div className="card">
              <div>Approved Runbooks</div>
              <h2>{flywheel?.approved_runbooks ?? 0}</h2>
            </div>
          </div>
          <div className="card">
            <h3>Flywheel Impact</h3>
            <p style={{ color: "#94a3b8", fontSize: 14 }}>
              Effective resolutions: {flywheel?.effective_resolutions ?? 0} | Clusters:{" "}
              {flywheel?.clusters ?? 0} | Knowledge transfer rate:{" "}
              {((flywheel?.knowledge_transfer_rate ?? 0) * 100).toFixed(1)}%
            </p>
          </div>
        </div>
      )}

      {tab === "tickets" && (
        <div className="card">
          <h3>Tickets ({tickets.length})</h3>
          {tickets.map((t) => (
            <div
              key={String(t.id)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid #243055",
              }}
            >
              <span>
                <strong>{String(t.id)}</strong> [{String(t.tier ?? "-")}] — {String(t.subject)} (
                {String(t.status)})
              </span>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => inspectTicket(String(t.id))}
              >
                Inspect Trace (SSE)
              </button>
            </div>
          ))}
          {selectedTicket && (
            <div className="card" style={{ marginTop: 16, background: "#0f172a" }}>
              <h4>Trace &amp; Live SSE Events</h4>
              <pre style={{ overflowX: "auto" }}>
                {JSON.stringify(selectedTicket, null, 2)}
              </pre>
              {sseEvents.length > 0 && (
                <pre style={{ color: "#7dd3fc", overflowX: "auto" }}>
                  {sseEvents.join("\n")}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "queue" && (
        <div className="card">
          <h3>HITL Escalation Queue ({escalations.length})</h3>
          {escalations.map((esc) => (
            <div key={String(esc.id)} className="card" style={{ background: "#0f172a" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <strong>{String(esc.ticket_id)}</strong> — {String(esc.reason)} (
                  {String(esc.status)})
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={() => claimEscalation(String(esc.id))}
                  >
                    Claim
                  </button>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => resolveEscalation(String(esc.id))}
                  >
                    Resolve
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "kb" && (
        <div className="card">
          <h3>Knowledge Base Documents ({docs.length})</h3>
          {docs.map((doc) => (
            <div
              key={String(doc.id)}
              style={{ padding: "6px 0", borderBottom: "1px solid #243055" }}
            >
              {String(doc.title)} — v{String(doc.current_version)} ({String(doc.status)})
            </div>
          ))}
        </div>
      )}

      {tab === "runbooks" && (
        <div className="card">
          <h3>Runbooks Review ({runbooks.length})</h3>
          {runbooks.map((rb) => (
            <div
              key={String(rb.id)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid #243055",
              }}
            >
              <span>
                {String(rb.title)} — <strong>{String(rb.status)}</strong>
              </span>
              {rb.status === "DRAFT" && (
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => reviewRunbook(String(rb.id), "approve")}
                  >
                    Approve
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={() => reviewRunbook(String(rb.id), "reject")}
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "console" && (
        <div className="card">
          <h3>Submit Test Ticket</h3>
          <form onSubmit={sendTestQuery}>
            <label>Subject</label>
            <input value={testSubject} onChange={(e) => setTestSubject(e.target.value)} required />
            <label>Body</label>
            <textarea value={testBody} onChange={(e) => setTestBody(e.target.value)} required />
            <button className="btn" type="submit">
              Submit Ticket
            </button>
          </form>
          {testResp && <pre style={{ marginTop: 12 }}>{testResp}</pre>}
        </div>
      )}
    </div>
  );
}
