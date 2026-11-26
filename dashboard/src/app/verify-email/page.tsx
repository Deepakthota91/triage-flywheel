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
  const token = searchParams.get("token") ?? "dev-verify-token";
  const [apiKey, setApiKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    apiClient
      .verifyEmail(token)
      .then((res) => {
        if (active) setApiKey(res.initial_api_key);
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
    <div className="mx-auto max-w-[540px] space-y-6 py-16">
      {error ? (
        <div
          role="alert"
          className="space-y-3 rounded-[var(--radius-table)] border border-[var(--danger)] bg-[var(--danger-bg)] p-6"
        >
          <h1 className="text-[20px] font-semibold text-[var(--danger)]">
            Verification failed
          </h1>
          <p className="text-[14px] text-[var(--ink)]">{error}</p>
          <Link
            href="/signup"
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--bg)] px-4 text-[14px] font-medium"
          >
            Return to sign up
          </Link>
        </div>
      ) : apiKey ? (
        <div className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
          <h1 className="text-[24px] font-semibold">Email verified</h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Copy your API key now. For security, the full key is shown once and
            cannot be retrieved again.
          </p>
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2.5">
            <code className="overflow-x-auto text-[13px] font-mono text-[var(--ink)]">
              {apiKey}
            </code>
            <Button variant="secondary" size="sm" onClick={copyKey}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </Button>
          </div>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Continue to log in
            </Link>
          </div>
        </div>
      ) : (
        <p className="text-[14px] text-[var(--text-muted)]">
          Verifying email address…
        </p>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <PublicShell>
      <React.Suspense
        fallback={
          <div className="mx-auto max-w-[540px] py-16 text-[14px] text-[var(--text-muted)]">
            Verifying…
          </div>
        }
      >
        <VerifyEmailInner />
      </React.Suspense>
    </PublicShell>
  );
}
