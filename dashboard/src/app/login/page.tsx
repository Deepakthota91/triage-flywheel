"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ShieldCheck } from "lucide-react";
import { PublicShell } from "@/site/public-shell";
import { Button, Input } from "@/ui";
import { ApiError, apiClient } from "@/lib/api/client";
import { isSafeNextPath } from "@/lib/auth/session";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

type LoginForm = z.infer<typeof loginSchema>;

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextRaw = searchParams.get("next");
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(values: LoginForm) {
    setServerError(null);
    try {
      await apiClient.login(values);
      router.push(isSafeNextPath(nextRaw));
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        setServerError(e.message);
      } else {
        setServerError("Unable to reach the authentication service. Ensure the backend is running.");
      }
    }
  }

  return (
    <div className="mx-auto grid max-w-[880px] gap-8 py-14 md:grid-cols-[1fr_400px]">
      <div className="flex flex-col justify-center space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--rail)] p-8 text-[var(--rail-ink)]">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-blue-400">
          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
          <span>Agency Workspace Access</span>
        </div>
        <h1 className="text-[24px] font-bold tracking-tight">
          Sign in to your triage console
        </h1>
        <p className="text-[13px] leading-[1.6] text-[var(--rail-muted)]">
          Sessions are authenticated via HttpOnly cookies and protected with per-session CSRF
          tokens. Role permissions (Admin, Resolver, Viewer) are enforced on every API call.
        </p>
      </div>

      <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6 shadow-[var(--shadow-card)]">
        <h2 className="mb-4 text-[18px] font-semibold">Staff log in</h2>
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
            label="Work email"
            type="email"
            autoComplete="email"
            placeholder="name@agency.org"
            error={errors.email?.message}
            {...register("email")}
          />

          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register("password")}
          />

          <div className="flex items-center justify-between text-[12.5px]">
            <Link href="/reset-password" className="text-[var(--accent)] hover:underline">
              Reset password
            </Link>
            <Link href="/signup" className="text-[var(--text-muted)] hover:text-[var(--ink)]">
              Create agency workspace
            </Link>
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <PublicShell>
      <React.Suspense
        fallback={
          <div className="mx-auto max-w-[420px] py-16 text-[13px] text-[var(--text-muted)]">
            Loading…
          </div>
        }
      >
        <LoginFormInner />
      </React.Suspense>
    </PublicShell>
  );
}
