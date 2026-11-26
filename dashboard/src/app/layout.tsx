import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Triage Flywheel — Autonomous Tiered Incident Triage",
  description: "Multi-tenant autonomous incident triage, grounded RAG, and HITL flywheel.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header style={{ borderBottom: "1px solid #243055", padding: "14px 24px" }}>
          <nav
            style={{
              maxWidth: 1100,
              margin: "0 auto",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 16,
            }}
          >
            <Link href="/" style={{ fontWeight: 700, fontSize: 18, color: "#fff" }}>
              Triage Flywheel
            </Link>
            <div style={{ display: "flex", gap: 18, fontSize: 14 }}>
              <Link href="/docs">API Docs</Link>
              <Link href="/status">Status</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/login">Login</Link>
              <Link href="/signup">Get API Key</Link>
            </div>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
