"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Check } from "lucide-react";
import { apiClient, ApiError } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { RoleGuard } from "@/dashboard/role-guard";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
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
  Textarea,
  useToast,
} from "@/ui";

function SettingsContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: () => apiClient.getSettings(),
  });

  // Config state
  const [displayName, setDisplayName] = React.useState("");
  const [tone, setTone] = React.useState<"formal" | "friendly" | "concise">("formal");
  const [scopeStatement, setScopeStatement] = React.useState("");
  const [retentionDays, setRetentionDays] = React.useState("180");
  const [quietHours, setQuietHours] = React.useState("");

  React.useEffect(() => {
    if (data?.config) {
      setDisplayName(data.config.display_name);
      setTone(data.config.tone);
      setScopeStatement(data.config.scope_statement);
      setRetentionDays(String(data.config.retention_days));
      setQuietHours(data.config.quiet_hours);
    }
  }, [data]);

  // One-time secret reveal modal
  const [revealedSecret, setRevealedSecret] = React.useState<{
    title: string;
    value: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  // Key form
  const [keyName, setKeyName] = React.useState("");
  // Staff form
  const [staffName, setStaffName] = React.useState("");
  const [staffEmail, setStaffEmail] = React.useState("");
  const [staffRole, setStaffRole] = React.useState<"ADMIN" | "RESOLVER" | "VIEWER">("RESOLVER");
  // Webhook form
  const [webhookUrl, setWebhookUrl] = React.useState("");
  // Delete all data
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiClient.updateConfig({
        ...data!.config,
        display_name: displayName,
        tone,
        scope_statement: scopeStatement,
        retention_days: Number(retentionDays) || 180,
        quiet_hours: quietHours,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notify({ title: "Settings saved", tone: "success" });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiClient.inviteStaff({ name: staffName, email: staffEmail, role: staffRole }),
    onSuccess: () => {
      setStaffName("");
      setStaffEmail("");
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notify({ title: "Staff member invited", tone: "success" });
    },
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      apiClient.createApiKey({ name: keyName, scopes: ["tickets:write", "tickets:read"] }),
    onSuccess: (res) => {
      setKeyName("");
      setRevealedSecret({ title: "New API key", value: res.full_key });
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  const rotateKeyMutation = useMutation({
    mutationFn: (id: string) => apiClient.rotateApiKey(id, 24),
    onSuccess: (res) => {
      setRevealedSecret({ title: "Rotated API key", value: res.full_key });
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notify({
        title: "Key rotated",
        description: "Previous key stays active for a 24-hour grace period.",
        tone: "success",
      });
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (id: string) => apiClient.revokeApiKey(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notify({ title: "API key revoked" });
    },
  });

  const createWebhookMutation = useMutation({
    mutationFn: () =>
      apiClient.createWebhook({
        url: webhookUrl,
        events: ["ticket.resolved", "ticket.escalated", "ticket.sla_warning"],
      }),
    onSuccess: (res) => {
      setWebhookUrl("");
      setRevealedSecret({
        title: "Webhook signing secret",
        value: res.signing_secret,
      });
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  const testWebhookMutation = useMutation({
    mutationFn: (id: string) => apiClient.testWebhook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notify({ title: "Test webhook delivered", tone: "success" });
    },
  });

  const deleteAllMutation = useMutation({
    mutationFn: () => apiClient.deleteAllTenantData(deleteConfirm),
    onSuccess: (res) => {
      setDeleteOpen(false);
      setDeleteConfirm("");
      notify({
        title: "Deletion scheduled",
        description: `Receipt ${res.receipt_id}. Data removal completes after the 24-hour safety delay.`,
      });
    },
    onError: (e) => {
      if (e instanceof ApiError) setDeleteError(e.message);
    },
  });

  if (isLoading || !data) {
    return <p className="text-[14px] text-[var(--text-muted)]">Loading settings…</p>;
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">Settings</h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Manage agency scope, staff roles, API keys, webhooks, and data retention.
        </p>
      </header>

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General &amp; scope</TabsTrigger>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="keys">API keys</TabsTrigger>
          <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
          <TabsTrigger value="deletion">Data deletion</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="pt-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveConfigMutation.mutate();
            }}
            className="max-w-[640px] space-y-4"
          >
            <Input
              label="Agency display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
            <Select
              label="Response tone"
              value={tone}
              onValueChange={(v) => setTone(v as "formal" | "friendly" | "concise")}
              options={[
                { value: "formal", label: "Formal" },
                { value: "friendly", label: "Friendly" },
                { value: "concise", label: "Concise" },
              ]}
            />
            <Textarea
              label="Scope statement"
              rows={3}
              hint="Out-of-scope questions receive a polite refusal or handoff."
              value={scopeStatement}
              onChange={(e) => setScopeStatement(e.target.value)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Quiet hours"
                value={quietHours}
                onChange={(e) => setQuietHours(e.target.value)}
              />
              <Input
                label="Ticket retention (days)"
                type="number"
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary" disabled={saveConfigMutation.isPending}>
              Save configuration
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="staff" className="space-y-6 pt-4">
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.staff.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell>{m.email}</TableCell>
                    <TableCell>{m.role}</TableCell>
                    <TableCell>
                      <Badge tone={m.active ? "success" : "neutral"}>
                        {m.active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
            }}
            className="max-w-[540px] space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4"
          >
            <h2 className="text-[16px] font-semibold">Invite staff member</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Name"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                required
              />
              <Input
                label="Email"
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                required
              />
            </div>
            <div className="w-48">
              <Select
                label="Role"
                value={staffRole}
                onValueChange={(v) => setStaffRole(v as "ADMIN" | "RESOLVER" | "VIEWER")}
                options={[
                  { value: "ADMIN", label: "Admin" },
                  { value: "RESOLVER", label: "Resolver" },
                  { value: "VIEWER", label: "Viewer" },
                ]}
              />
            </div>
            <Button type="submit" variant="secondary">Send invite</Button>
          </form>
        </TabsContent>

        <TabsContent value="keys" className="space-y-6 pt-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createKeyMutation.mutate();
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="w-72">
              <Input
                label="New API key name"
                placeholder="Channel integration key"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="primary" disabled={createKeyMutation.isPending}>
              Create API key
            </Button>
          </form>

          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Prefix</TableHeaderCell>
                  <TableHeaderCell>Scopes</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.keys.map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="font-medium">{k.name}</TableCell>
                    <TableCell className="font-mono text-[13px]">{k.prefix}…</TableCell>
                    <TableCell className="text-[13px] text-[var(--text-muted)]">
                      {k.scopes.join(", ")}
                    </TableCell>
                    <TableCell className="tabular-nums text-[13px]">
                      {formatDateTime(k.created_at)}
                    </TableCell>
                    <TableCell>
                      {k.revoked_at ? (
                        <Badge tone="danger">Revoked</Badge>
                      ) : k.grace_until ? (
                        <Badge tone="warn">Grace period</Badge>
                      ) : (
                        <Badge tone="success">Active</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {!k.revoked_at ? (
                        <div className="flex gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => rotateKeyMutation.mutate(k.id)}
                          >
                            Rotate key
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => revokeKeyMutation.mutate(k.id)}
                          >
                            Revoke
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </TabsContent>

        <TabsContent value="webhooks" className="space-y-6 pt-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createWebhookMutation.mutate();
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="w-80">
              <Input
                label="HTTPS endpoint URL"
                placeholder="https://portal.agency.gov/webhooks/triage"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="primary">Add webhook</Button>
          </form>

          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Endpoint</TableHeaderCell>
                  <TableHeaderCell>Events</TableHeaderCell>
                  <TableHeaderCell>Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.webhooks.map((wh) => (
                  <TableRow key={wh.id}>
                    <TableCell className="font-mono text-[13px]">{wh.url}</TableCell>
                    <TableCell className="text-[13px] text-[var(--text-muted)]">
                      {wh.events.join(", ")}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => testWebhookMutation.mutate(wh.id)}
                      >
                        Send test delivery
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <div className="space-y-2">
            <h2 className="text-[16px] font-semibold">Recent deliveries</h2>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Event</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Attempts</TableHeaderCell>
                    <TableHeaderCell>HTTP</TableHeaderCell>
                    <TableHeaderCell>Timestamp</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody className="tabular-nums">
                  {data.deliveries.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono text-[13px]">{d.event}</TableCell>
                      <TableCell>
                        <Badge tone={d.status === "DELIVERED" ? "success" : "warn"}>
                          {d.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{d.attempts}</TableCell>
                      <TableCell>{d.status_code ?? "—"}</TableCell>
                      <TableCell className="text-[13px] text-[var(--text-muted)]">
                        {formatDateTime(d.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </div>
        </TabsContent>

        <TabsContent value="deletion" className="pt-4">
          <div className="max-w-[580px] space-y-4 rounded-[var(--radius-table)] border border-[var(--danger)] p-5">
            <h2 className="text-[18px] font-semibold text-[var(--danger)]">
              Delete all agency data
            </h2>
            <p className="text-[14px] text-[var(--text-muted)]">
              Schedules permanent removal of all documents, chunks, vectors,
              tickets, runbooks, and API keys for{" "}
              <strong className="text-[var(--ink)]">{data.config.display_name}</strong>.
              A 24-hour safety delay applies before irreversible deletion executes.
            </p>
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete all data
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      {/* One-time secret reveal modal */}
      <Dialog open={Boolean(revealedSecret)} onOpenChange={(o) => !o && setRevealedSecret(null)}>
        <DialogContent
          title={revealedSecret?.title ?? "Secret created"}
          description="Copy this value now. It is shown once and cannot be retrieved again."
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2.5">
              <code className="overflow-x-auto text-[13px] font-mono">
                {revealedSecret?.value}
              </code>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!revealedSecret) return;
                  navigator.clipboard.writeText(revealedSecret.value);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => setRevealedSecret(null)}>
                Done
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Typed confirmation for tenant deletion */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent
          title={`Delete all data for "${data.config.display_name}"`}
          description="This action cannot be undone after the 24-hour delay expires."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDeleteError(null);
              deleteAllMutation.mutate();
            }}
            className="space-y-4"
          >
            <Input
              label={`Type "${data.config.display_name}" to confirm`}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              error={deleteError ?? undefined}
              required
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={deleteAllMutation.isPending}>
                Schedule permanent deletion
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <RoleGuard section="settings">
      <SettingsContent />
    </RoleGuard>
  );
}
