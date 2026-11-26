"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { PublicShell } from "@/site/public-shell";
import { Button, Input } from "@/ui";
import { apiClient } from "@/lib/api/client";

const resetSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

type ResetForm = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const [sent, setSent] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
  });

  async function onSubmit(values: ResetForm) {
    await apiClient.requestPasswordReset(values.email);
    setSent(true);
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-[420px] space-y-6 py-16">
        {sent ? (
          <div className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
            <h1 className="text-[24px] font-semibold">Check your inbox</h1>
            <p className="text-[14px] text-[var(--text-muted)]">
              If an account exists for that address, we sent a password reset
              link.
            </p>
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--rule)] px-4 text-[14px] font-medium"
            >
              Return to log in
            </Link>
          </div>
        ) : (
          <>
            <header className="space-y-2">
              <h1 className="text-[24px] font-semibold tracking-tight">
                Reset password
              </h1>
              <p className="text-[14px] text-[var(--text-muted)]">
                Enter your staff email address to receive a reset link.
              </p>
            </header>

            <form
              onSubmit={handleSubmit(onSubmit)}
              className="space-y-4"
              noValidate
            >
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                error={errors.email?.message}
                {...register("email")}
              />
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Sending link…" : "Send reset link"}
              </Button>
            </form>
          </>
        )}
      </div>
    </PublicShell>
  );
}
