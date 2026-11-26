"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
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
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(values: LoginForm) {
    setServerError(null);
    try {
      const res = await apiClient.login(values);
      if (res.user.role === "OPERATOR") {
        router.push("/operator");
        router.refresh();
        return;
      }
      router.push(isSafeNextPath(nextRaw));
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        setServerError(e.message);
      } else {
        setServerError("Unable to sign in. Check your connection and try again.");
      }
    }
  }

  return (
    <div className="mx-auto max-w-[420px] space-y-6 py-16">
      <header className="space-y-2">
        <h1 className="text-[24px] font-semibold tracking-tight">Log in</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Sign in with your agency staff account to open the dashboard.
        </p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[14px] text-[var(--danger)]"
          >
            {serverError}
          </div>
        ) : null}

        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="admin@metrowater.example"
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

        <div className="flex items-center justify-between text-[13px]">
          <Link
            href="/reset-password"
            className="text-[var(--accent)] hover:underline"
          >
            Reset password
          </Link>
          <Link href="/signup" className="text-[var(--text-muted)] hover:text-[var(--ink)]">
            Create an agency account
          </Link>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Signing in…" : "Log in"}
        </Button>
      </form>

      {process.env.NODE_ENV !== "production" ? (
        <div className="space-y-2 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[13px]">
          <div className="font-semibold text-[var(--ink)]">
            Local mock accounts (dev only)
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "Admin", email: "admin@metrowater.example" },
              { label: "Resolver", email: "resolver@metrowater.example" },
              { label: "Viewer", email: "viewer@metrowater.example" },
            ].map((acct) => (
              <button
                key={acct.email}
                type="button"
                onClick={() => {
                  setValue("email", acct.email);
                  setValue("password", "Password123!");
                }}
                className="rounded-[4px] border border-[var(--rule)] bg-[var(--bg)] px-2.5 py-1 text-[12px] font-medium hover:bg-[var(--surface)]"
              >
                {acct.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function LoginPage() {
  return (
    <PublicShell>
      <React.Suspense
        fallback={
          <div className="mx-auto max-w-[420px] py-16 text-[14px] text-[var(--text-muted)]">
            Loading…
          </div>
        }
      >
        <LoginFormInner />
      </React.Suspense>
    </PublicShell>
  );
}
