"use client";

import { useEffect, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

export default function StatusPage() {
  const [status, setStatus] = useState<string>("checking...");

  useEffect(() => {
    fetch(`${API_BASE}/healthz`)
      .then((r) => r.json())
      .then((d) => setStatus(`${d.status} (${d.service})`))
      .catch(() => setStatus("unreachable"));
  }, []);

  return (
    <div className="card">
      <h2>Platform Status</h2>
      <p>
        Backend API: <strong>{status}</strong>
      </p>
    </div>
  );
}
