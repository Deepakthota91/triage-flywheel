"use client";

import * as React from "react";
import { notFound } from "next/navigation";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogTrigger,
  EmptyState,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from "@/ui";

export default function ComponentPreviewPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const [tier, setTier] = React.useState("low");
  const { notify } = useToast();

  return (
    <main className="mx-auto max-w-[960px] space-y-8 px-6 py-10">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold">Component preview</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Development-only preview of base UI primitives and design tokens.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold">Buttons & Badges</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary action</Button>
          <Button variant="secondary">Secondary action</Button>
          <Button variant="ghost">Ghost action</Button>
          <Button variant="danger">Delete document</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Neutral</Badge>
          <Badge tone="accent">Low tier</Badge>
          <Badge tone="success">Verified</Badge>
          <Badge tone="warn">Expiring in 7d</Badge>
          <Badge tone="danger">Expired</Badge>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Agency name"
          placeholder="MetroWater Board"
          hint="Shown in the dashboard header."
        />
        <Input
          label="Webhook URL"
          defaultValue="http://localhost:8000"
          error="Webhook endpoints must use HTTPS."
        />
        <Select
          label="Tier filter"
          value={tier}
          onValueChange={setTier}
          options={[
            { value: "low", label: "Low" },
            { value: "moderate", label: "Moderate" },
            { value: "hard", label: "Hard" },
          ]}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold">Tabs & Table</h2>
        <Tabs defaultValue="first">
          <TabsList>
            <TabsTrigger value="first">Active</TabsTrigger>
            <TabsTrigger value="second">Expired</TabsTrigger>
          </TabsList>
          <TabsContent value="first" className="pt-3">
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Document</TableHeaderCell>
                    <TableHeaderCell>Service</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell>Billing Policy</TableCell>
                    <TableCell>Billing dispute</TableCell>
                    <TableCell>
                      <Badge tone="success">Indexed</Badge>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </TabsContent>
          <TabsContent value="second" className="pt-3">
            <EmptyState
              title="No expired documents"
              description="Documents past their valid_until date appear here for replacement or extension."
              action={<Button variant="secondary">Upload document</Button>}
            />
          </TabsContent>
        </Tabs>
      </section>

      <section className="flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Open dialog</Button>
          </DialogTrigger>
          <DialogContent
            title="Confirm action"
            description="Dialogs trap focus and restore it on close."
          >
            <p className="text-[14px] text-[var(--text-muted)]">
              Example dialog body.
            </p>
          </DialogContent>
        </Dialog>

        <Button
          variant="secondary"
          onClick={() =>
            notify({
              title: "Key rotated",
              description: "Previous key remains valid for 24 hours.",
              tone: "success",
            })
          }
        >
          Trigger toast
        </Button>
      </section>
    </main>
  );
}
