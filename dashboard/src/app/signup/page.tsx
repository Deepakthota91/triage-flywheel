"use client";

import { useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

export default function SignupPage() {
  const [agencyName, setAgencyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch(`${API_BASE}/v1/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agency_name: agencyName, email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.detail || "Signup failed");
      return;
    }
    setVerifyToken(data.verification_token || "");
  }

  async function handleVerify() {
    setError("");
    const res = await fetch(`${API_BASE}/v1/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verification_token: verifyToken }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.detail || "Verification failed");
      return;
    }
    setApiKey(data.api_key || "");
  }

  return (
    <div className="card" style={{ maxWidth: 520, margin: "0 auto" }}>
      <h2>Register Your Agency</h2>
      {error && <p style={{ color: "#f87171" }}>{error}</p>}
      <form onSubmit={handleSignup}>
        <label>Agency Name</label>
        <input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} required />
        <label>Admin Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password (min 8 chars)</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button className="btn" type="submit">
          Sign Up
        </button>
      </form>

      {verifyToken && (
        <div style={{ marginTop: 20, borderTop: "1px solid #243055", paddingTop: 16 }}>
          <p style={{ fontSize: 14 }}>
            Verification token generated (check Mailpit in dev): <code>{verifyToken}</code>
          </p>
          <button className="btn" type="button" onClick={handleVerify}>
            Verify Email &amp; Issue API Key
          </button>
        </div>
      )}

      {apiKey && (
        <div className="card" style={{ marginTop: 16, background: "#0f172a" }}>
          <strong>Your API Key (shown once — copy now):</strong>
          <pre style={{ overflowX: "auto" }}>{apiKey}</pre>
        </div>
      )}
    </div>
  );
}
