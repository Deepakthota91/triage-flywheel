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

  const { data: configData, isLoading } = useQuery({
    queryKey: ["settings-config"],
    queryFn: () => apiClient.getConfig(),
  });
  const { data: staffData } = useQuery({
    queryKey: ["settings-staff"],
    queryFn: () => apiClient.listStaff(),
  });
  const { data: keysData } = useQuery({
    queryKey: ["settings-keys"],
    queryFn: () => apiClient.listKeys(),
  });
  const { data: webhooksData } = useQuery({
    queryKey: ["settings-webhooks"],
    queryFn: () => apiClient.listWebhooks(),
  });
  const { data: deliveriesData } = useQuery({
    queryKey: ["settings-deliveries"],
    queryFn: () => apiClient.listWebhookDeliveries(),
  });

  const [tone, setTone] = React.useState("formal");
  const [scopeStatement, setScopeStatement] = React.useState("");
  const [retentionDays, setRetentionDays] = React.useState("180");
  const [quietHours, setQuietHours] = React.useState("");

  React.useEffect(() => {
    if (configData) {
      setTone(configData.tone || "formal");
      setScopeStatement(configData.scope_statement || "");
      setRetentionDays(String(configData.retention_days ?? 180));
      setQuietHours(configData.quiet_hours || "");
    }
  }, [configData]);

  const [revealedSecret, setRevealedSecret] = React.useState<{
    title: string;
    value: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const [keyName, setKeyName] = React.useState("");
  const [staffEmail, setStaffEmail] = React.useState("");
  const [staffRole, setStaffRole] = React.useState<"ADMIN" | "RESOLVER" | "VIEWER">("RESOLVER");
  const [webhookUrl, setWebhookUrl] = React.useState("");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiClient.updateConfig({
        tone,
        scope_statement: scopeStatement,
        retention_days: Number(retentionDays) || 180,
        quiet_hours: quietHours,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings-config"] });
      notify({ title: "Configuration saved", tone: "success" });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () => apiClient.inviteStaff({ email: staffEmail, role: staffRole }),
    onSuccess: () => {
      setStaffEmail("");
      queryClient.invalidateQueries({ queryKey: ["settings-staff"] });
      notify({ title: "Staff user added", tone: "success" });
    },
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      apiClient.createApiKey({ name: keyName, scopes: ["tickets:write", "tickets:read"] }),
    onSuccess: (res) => {
      setKeyName("");
      setRevealedSecret({ title: "New API key", value: res.full_key });
      queryClient.invalidateQueries({ queryKey: ["settings-keys"] });
    },
  });

  const rotateKeyMutation = useMutation({
    mutationFn: (id: string) => apiClient.rotateApiKey(id),
    onSuccess: (res) => {
      setRevealedSecret({ title: "Rotated API key", value: res.api_key });
      queryClient.invalidateQueries({ queryKey: ["settings-keys"] });
      notify({ title: "Key rotated", tone: "success" });
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (id: string) => apiClient.revokeApiKey(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings-keys"] });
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
      setRevealedSecret({ title: "Webhook signing secret", value: res.secret });
      queryClient.invalidateQueries({ queryKey: ["settings-webhooks"] });
    },
  });

  const deleteAllMutation = useMutation({
    mutationFn: () => apiClient.deleteAllTenantData(),
    onSuccess: (res) => {
      setDeleteOpen(false);
      setDeleteConfirm("");
      notify({
        title: "Tenant deletion scheduled",
        description: `Receipt ${res.receipt_id}`,
      });
    },
    onError: (e) => {
      if (e instanceof ApiError) setDeleteError(e.message);
    },
  });

  if (isLoading) {
    return <p className="text-[13px] text-[var(--text-muted)]">Loading settings…</p>;
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[20px] font-semibold tracking-tight">Settings</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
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
            className="max-w-[640px] space-y-4 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-5 shadow-[var(--shadow-card)]"
          >
            <Select
              label="Response tone"
              value={tone}
              onValueChange={setTone}
              options={[
                { value: "formal", label: "Formal" },
                { value: "friendly", label: "Friendly" },
                { value: "concise", label: "Concise" },
              ]}
            />
            <Textarea
              label="Scope statement"
              rows={3}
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

        <TabsContent value="staff" className="grid gap-6 pt-4 lg:grid-cols-[1fr_340px]">
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(staffData?.items ?? []).map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.email}</TableCell>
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
            className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]"
          >
            <h2 className="text-[14px] font-semibold">Add staff member</h2>
            <Input
              label="Email"
              type="email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              required
            />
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
            <Button type="submit" variant="primary" className="w-full">
              Add staff
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="keys" className="space-y-4 pt-4">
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
                placeholder="Production integration"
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
                {(keysData?.items ?? []).map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="font-medium">{k.name}</TableCell>
                    <TableCell className="font-mono text-[12px]">{k.prefix}…</TableCell>
                    <TableCell className="text-[12px] text-[var(--text-muted)]">
                      {k.scopes.join(", ")}
                    </TableCell>
                    <TableCell className="tabular-nums text-[12px]">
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

        <TabsContent value="webhooks" className="space-y-4 pt-4">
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
                  <TableHeaderCell>Active</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(webhooksData?.items ?? []).map((wh) => (
                  <TableRow key={wh.id}>
                    <TableCell className="font-mono text-[12px]">{wh.url}</TableCell>
                    <TableCell className="text-[12px] text-[var(--text-muted)]">
                      {wh.events.join(", ")}
                    </TableCell>
                    <TableCell>
                      <Badge tone={wh.active ? "success" : "neutral"}>
                        {wh.active ? "Active" : "Paused"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Delivery ID</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Attempts</TableHeaderCell>
                  <TableHeaderCell>HTTP</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody className="tabular-nums">
                {(deliveriesData?.items ?? []).map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-mono text-[12px]">{d.id}</TableCell>
                    <TableCell>
                      <Badge tone={d.status === "DELIVERED" ? "success" : "warn"}>
                        {d.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{d.attempts}</TableCell>
                    <TableCell>{d.last_status_code ?? "—"}</TableCell>
                    <TableCell className="text-[12px] text-[var(--text-muted)]">
                      {formatDateTime(d.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </TabsContent>

        <TabsContent value="deletion" className="pt-4">
          <div className="max-w-[580px] space-y-4 rounded-[var(--radius-table)] border border-[var(--danger)] bg-[var(--panel)] p-5">
            <h2 className="text-[16px] font-semibold text-[var(--danger)]">
              Delete all agency data
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              Permanently deletes all documents, vectors, tickets, runbooks, and API keys for this
              tenant and issues a deletion receipt.
            </p>
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete all data
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(revealedSecret)} onOpenChange={(o) => !o && setRevealedSecret(null)}>
        <DialogContent
          title={revealedSecret?.title ?? "Secret created"}
          description="Copy this value now. It is shown once and never stored in plaintext."
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2">
              <code className="overflow-x-auto text-[12px] font-mono">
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

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent
          title="Confirm permanent tenant deletion"
          description="Type DELETE to confirm removing all agency records, files, and vectors."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDeleteError(null);
              if (deleteConfirm !== "DELETE") {
                setDeleteError("Type DELETE exactly to confirm.");
                return;
              }
              deleteAllMutation.mutate();
            }}
            className="space-y-4"
          >
            <Input
              label="Type DELETE to confirm"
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
                Delete all data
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
