"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { RoleGuard } from "@/dashboard/role-guard";
import { Badge, Button, Input, Textarea } from "@/ui";

function TestConsoleContent() {
  const [subject, setSubject] = React.useState("Late fee waiver question");
  const [body, setBody] = React.useState(
    "Can I waive the late fee on my municipal water bill this cycle?"
  );

  const mutation = useMutation({
    mutationFn: () => apiClient.runTestQuery({ subject, body }),
  });

  return (
    <div className="max-w-[720px] space-y-6">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">Test console</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Send a sample customer question through your agency&apos;s active
          documents and scope statement.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-4"
      >
        <Input
          label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
        />
        <Textarea
          label="Customer message"
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
        />
        <Button type="submit" variant="primary" disabled={mutation.isPending}>
          {mutation.isPending ? "Running…" : "Send test query"}
        </Button>
      </form>

      {mutation.data ? (
        <section className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] pb-3">
            <span className="font-mono text-[13px] text-[var(--text-muted)]">
              {mutation.data.ticket_id}
            </span>
            <div className="flex gap-2">
              <Badge tone="neutral" showIcon={false}>{mutation.data.tier}</Badge>
              <Badge tone={mutation.data.status === "AUTO_RESOLVED" ? "success" : "warn"}>
                {mutation.data.status.replace(/_/g, " ")}
              </Badge>
            </div>
          </div>
          {mutation.data.answer ? (
            <p className="text-[14px]">{mutation.data.answer}</p>
          ) : (
            <p className="text-[14px] text-[var(--text-muted)]">
              Escalated to your human queue because no active document verified
              this claim.
            </p>
          )}
          {mutation.data.citations.length > 0 ? (
            <div className="text-[13px] text-[var(--text-muted)]">
              Citations:{" "}
              {mutation.data.citations.map((c) => `${c.title} (${c.section})`).join(", ")}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export default function TestConsolePage() {
  return (
    <RoleGuard section="testConsole">
      <TestConsoleContent />
    </RoleGuard>
  );
}
