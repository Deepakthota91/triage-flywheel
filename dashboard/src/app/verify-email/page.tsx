"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Copy, Check } from "lucide-react";
import { PublicShell } from "@/site/public-shell";
import { Button } from "@/ui";
import { ApiError, apiClient } from "@/lib/api/client";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [apiKey, setApiKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!token) {
      setError("Missing verification token. Open the verification link from your email.");
      return;
    }
    let active = true;
    apiClient
      .verifyEmail(token)
      .then((res) => {
        if (active) setApiKey(res.api_key);
      })
      .catch((e) => {
        if (active) {
          setError(
            e instanceof ApiError
              ? e.message
              : "Verification failed. Request a new link from sign-up."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  function copyKey() {
    if (!apiKey) return;
    navigator.clipboard.writeText(apiKey);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-[540px] py-14">
      <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6 shadow-[var(--shadow-card)]">
        {error ? (
          <div role="alert" className="space-y-3">
            <h1 className="text-[18px] font-semibold text-[var(--danger)]">
              Verification failed
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">{error}</p>
            <Link
              href="/signup"
              className="inline-flex h-8 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-3 text-[13px] font-medium"
            >
              Return to sign up
            </Link>
          </div>
        ) : apiKey ? (
          <div className="space-y-4">
            <h1 className="text-[20px] font-semibold">Workspace activated</h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Copy your API key now. For security, the full secret is shown once and stored only
              as a SHA-256 hash.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2">
              <code className="overflow-x-auto text-[12px] font-mono text-[var(--ink)]">
                {apiKey}
              </code>
              <Button variant="secondary" size="sm" onClick={copyKey}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Sign in to dashboard
            </Link>
          </div>
        ) : (
          <p className="text-[13px] text-[var(--text-muted)]">Verifying workspace token…</p>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <PublicShell>
      <React.Suspense
        fallback={
          <div className="mx-auto max-w-[540px] py-16 text-[13px] text-[var(--text-muted)]">
            Verifying…
          </div>
        }
      >
        <VerifyEmailInner />
      </React.Suspense>
    </PublicShell>
  );
}
