import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "triage-flywheel — Grounded support from your agency's documents",
  description:
    "Connect your support channels to an AI triage engine that cites your agency's active documents, checks claims before replying, and routes unresolved cases to your team.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="csrf-token" content="csrf-session-token" />
      </head>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
