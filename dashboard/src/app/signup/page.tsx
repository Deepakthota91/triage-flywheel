"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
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
  const [submittedEmail, setSubmittedEmail] = React.useState<string | null>(null);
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
      setSubmittedEmail(res.verification_email);
    } catch (e) {
      if (e instanceof ApiError) {
        setServerError(e.message);
      } else {
        setServerError("Unable to create account. Try again.");
      }
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-[440px] space-y-6 py-16">
        {submittedEmail ? (
          <div className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
            <h1 className="text-[24px] font-semibold">Check your email</h1>
            <p className="text-[14px] text-[var(--text-muted)]">
              We sent a one-time verification link to{" "}
              <strong className="text-[var(--ink)]">{submittedEmail}</strong>.
              The link expires in 24 hours.
            </p>
            <div className="pt-2">
              <Link
                href="/verify-email?token=dev-verify-token"
                className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Open verification step
              </Link>
            </div>
          </div>
        ) : (
          <>
            <header className="space-y-2">
              <h1 className="text-[24px] font-semibold tracking-tight">
                Get your API key
              </h1>
              <p className="text-[14px] text-[var(--text-muted)]">
                Create an agency workspace. Your first API key is generated
                once you verify your email.
              </p>
            </header>

            <form
              onSubmit={handleSubmit(onSubmit)}
              className="space-y-4"
              noValidate
            >
              {serverError ? (
                <div
                  role="alert"
                  className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[14px] text-[var(--danger)]"
                >
                  {serverError}
                </div>
              ) : null}

              <Input
                label="Agency name"
                placeholder="MetroWater Board"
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
                hint="At least 8 characters."
                error={errors.password?.message}
                {...register("password")}
              />

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Creating workspace…" : "Get your API key"}
              </Button>
            </form>

            <p className="text-[13px] text-[var(--text-muted)]">
              Already have an account?{" "}
              <Link href="/login" className="text-[var(--accent)] hover:underline">
                Log in
              </Link>
            </p>
          </>
        )}
      </div>
    </PublicShell>
  );
}
