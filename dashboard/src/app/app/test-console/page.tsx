"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { RoleGuard } from "@/dashboard/role-guard";
import { Badge, Button, Input, Textarea } from "@/ui";

function TestConsoleContent() {
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");

  const mutation = useMutation({
    mutationFn: () => apiClient.runTestQuery({ subject, body }),
  });

  return (
    <div className="max-w-[740px] space-y-5">
      <header>
        <h1 className="text-[20px] font-semibold tracking-tight">Test console</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Submit a live ticket directly to <code>POST /v1/tickets</code> using your active
          agency documents and scope configuration.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]"
      >
        <Input
          label="Subject"
          placeholder="Enter customer question subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
        />
        <Textarea
          label="Customer message"
          rows={3}
          placeholder="Describe the customer's question or incident…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
        />
        <Button type="submit" variant="primary" disabled={mutation.isPending}>
          {mutation.isPending ? "Submitting…" : "Send test ticket"}
        </Button>
      </form>

      {mutation.data ? (
        <section className="space-y-2 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[12px] text-[var(--text-muted)]">
              {mutation.data.ticket_id}
            </span>
            <Badge tone="accent">{mutation.data.status}</Badge>
          </div>
          <p className="text-[13px] text-[var(--text-muted)]">
            Ticket accepted by FastAPI. Inspect full trace and answer on the Tickets page.
          </p>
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
