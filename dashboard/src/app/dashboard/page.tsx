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

export default function DashboardPage() {
  const [apiKey, setApiKey] = useState("");
  const [tab, setTab] = useState<"overview" | "queue" | "kb" | "runbooks" | "console">(
    "overview"
  );
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [escalations, setEscalations] = useState<Array<Record<string, unknown>>>([]);
  const [docs, setDocs] = useState<Array<Record<string, unknown>>>([]);
  const [runbooks, setRunbooks] = useState<Array<Record<string, unknown>>>([]);
  const [testSubject, setTestSubject] = useState("");
  const [testBody, setTestBody] = useState("");
  const [testResp, setTestResp] = useState<string>("");

  async function refreshAll() {
    const headers: Record<string, string> = apiKey ? { "X-API-Key": apiKey } : {};
    const opts: RequestInit = { headers, credentials: "include" };

    const [sRes, eRes, dRes, rRes] = await Promise.all([
      fetch(`${API_BASE}/v1/stats/overview`, opts),
      fetch(`${API_BASE}/v1/escalations`, opts),
      fetch(`${API_BASE}/v1/documents`, opts),
      fetch(`${API_BASE}/v1/runbooks`, opts),
    ]);
    if (sRes.ok) setStats(await sRes.json());
    if (eRes.ok) setEscalations((await eRes.json()).items || []);
    if (dRes.ok) setDocs((await dRes.json()).items || []);
    if (rRes.ok) setRunbooks((await rRes.json()).items || []);
  }

  async function sendTestQuery(e: React.FormEvent) {
    e.preventDefault();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(apiKey ? { "X-API-Key": apiKey } : {}),
    };
    const res = await fetch(`${API_BASE}/v1/tickets`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        customer_ref: "console_tester",
        subject: testSubject,
        body: testBody,
      }),
    });
    setTestResp(JSON.stringify(await res.json(), null, 2));
  }

  return (
    <div>
      <div className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <input
          placeholder="Optional X-API-Key (or sign in at /login)"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          style={{ marginBottom: 0 }}
        />
        <button className="btn" type="button" onClick={refreshAll}>
          Load Tenant Data
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {(["overview", "queue", "kb", "runbooks", "console"] as const).map((t) => (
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
            <div>Cost / Ticket</div>
            <h2>${(stats?.cost_per_ticket_usd ?? 0).toFixed(4)}</h2>
          </div>
        </div>
      )}

      {tab === "queue" && (
        <div className="card">
          <h3>HITL Escalation Queue ({escalations.length})</h3>
          {escalations.map((esc) => (
            <div key={String(esc.id)} className="card" style={{ background: "#0f172a" }}>
              <strong>{String(esc.ticket_id)}</strong> — {String(esc.reason)} ({String(esc.status)})
            </div>
          ))}
        </div>
      )}

      {tab === "kb" && (
        <div className="card">
          <h3>Knowledge Base Documents ({docs.length})</h3>
          {docs.map((doc) => (
            <div key={String(doc.id)} style={{ padding: "6px 0", borderBottom: "1px solid #243055" }}>
              {String(doc.title)} — v{String(doc.current_version)} ({String(doc.status)})
            </div>
          ))}
        </div>
      )}

      {tab === "runbooks" && (
        <div className="card">
          <h3>Runbooks ({runbooks.length})</h3>
          {runbooks.map((rb) => (
            <div key={String(rb.id)} style={{ padding: "6px 0", borderBottom: "1px solid #243055" }}>
              {String(rb.title)} — {String(rb.status)}
            </div>
          ))}
        </div>
      )}

      {tab === "console" && (
        <div className="card">
          <h3>Test Query Console</h3>
          <form onSubmit={sendTestQuery}>
            <label>Subject</label>
            <input value={testSubject} onChange={(e) => setTestSubject(e.target.value)} required />
            <label>Body</label>
            <textarea value={testBody} onChange={(e) => setTestBody(e.target.value)} required />
            <button className="btn" type="submit">
              Submit Test Ticket
            </button>
          </form>
          {testResp && <pre style={{ marginTop: 12 }}>{testResp}</pre>}
        </div>
      )}
    </div>
  );
}
