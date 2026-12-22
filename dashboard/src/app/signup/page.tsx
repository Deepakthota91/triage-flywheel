"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound } from "lucide-react";
import { PublicShell } from "@/site/public-shell";
import { Button, Input } from "@/ui";
import { ApiError, apiClient } from "@/lib/api/client";

const signupSchema = z.object({
  agency_name: z.string().min(2, "Enter your agency name (at least 2 characters)."),
  email: z.string().email("Enter a valid work email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

type SignupForm = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const [result, setResult] = React.useState<{
    tenant_id: string;
    verification_token: string;
  } | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
  });

  async function onSubmit(values: SignupForm) {
    setServerError(null);
    try {
      const res = await apiClient.signup(values);
      setResult({
        tenant_id: res.tenant_id,
        verification_token: res.verification_token,
      });
    } catch (e) {
      if (e instanceof ApiError) {
        setServerError(e.message);
      } else {
        setServerError("Unable to reach the backend service. Ensure FastAPI is running.");
      }
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-[460px] py-14">
        <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6 shadow-[var(--shadow-card)]">
          {result ? (
            <div className="space-y-4">
              <h1 className="text-[20px] font-semibold">Verify your workspace</h1>
              <p className="text-[13px] text-[var(--text-muted)]">
                Your agency workspace has been provisioned. Complete email verification to activate
                your account and generate your initial API key.
              </p>
              <Link
                href={`/verify-email?token=${encodeURIComponent(result.verification_token)}`}
                className="inline-flex h-9 w-full items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Verify &amp; generate API key
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              <header className="space-y-1">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent)]">
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Agency Onboarding</span>
                </div>
                <h1 className="text-[20px] font-semibold tracking-tight">
                  Create agency workspace
                </h1>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Provision an isolated tenant with free-tier quotas and generate your API key.
                </p>
              </header>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                {serverError ? (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-bg)] px-3 py-2 text-[13px] text-[var(--danger)]"
                  >
                    {serverError}
                  </div>
                ) : null}

                <Input
                  label="Agency name"
                  placeholder="City Services Department"
                  error={errors.agency_name?.message}
                  {...register("agency_name")}
                />

                <Input
                  label="Administrator email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@agency.gov"
                  error={errors.email?.message}
                  {...register("email")}
                />

                <Input
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                  hint="Minimum 8 characters."
                  error={errors.password?.message}
                  {...register("password")}
                />

                <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? "Creating workspace…" : "Create workspace"}
                </Button>
              </form>

              <p className="text-[12.5px] text-[var(--text-muted)]">
                Already registered?{" "}
                <Link href="/login" className="font-medium text-[var(--accent)] hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
