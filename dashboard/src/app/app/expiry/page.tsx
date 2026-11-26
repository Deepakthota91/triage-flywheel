"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import type { DocumentItem } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { RoleGuard } from "@/dashboard/role-guard";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  useToast,
} from "@/ui";

function ExpiryContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [extendDoc, setExtendDoc] = React.useState<DocumentItem | null>(null);
  const [newDate, setNewDate] = React.useState("2027-06-30");
  const [reason, setReason] = React.useState("");

  const [replaceDoc, setReplaceDoc] = React.useState<DocumentItem | null>(null);
  const [replaceDate, setReplaceDate] = React.useState("2027-12-31");

  const { data, isLoading } = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiClient.listDocuments(),
  });

  const extendMutation = useMutation({
    mutationFn: () =>
      apiClient.extendDocument(extendDoc!.id, {
        valid_until: new Date(newDate).toISOString(),
        reason,
      }),
    onSuccess: () => {
      setExtendDoc(null);
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Document expiry extended", tone: "success" });
    },
  });

  const replaceMutation = useMutation({
    mutationFn: () =>
      apiClient.replaceDocument(replaceDoc!.id, {
        valid_until: new Date(replaceDate).toISOString(),
      }),
    onSuccess: () => {
      setReplaceDoc(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Document replaced and indexed", tone: "success" });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: (id: string) => apiClient.reindexDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Re-index queued", tone: "success" });
    },
  });

  const nowMs = new Date("2026-11-26T12:00:00Z").getTime();
  const expiringOrExpired = (data?.items ?? []).filter((d) => {
    if (d.status === "EXPIRED") return true;
    if (!d.valid_until) return false;
    const diffDays = (new Date(d.valid_until).getTime() - nowMs) / 86400000;
    return diffDays <= 30;
  });

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--rule)] pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight">
          Document expiry
        </h1>
        <p className="text-[14px] text-[var(--text-muted)]">
          Documents expiring within 7 days, within 30 days, or already expired.
          Expired documents are excluded from answers automatically.
        </p>
      </header>

      {isLoading ? (
        <p className="text-[14px] text-[var(--text-muted)]">Checking expiry dates…</p>
      ) : !expiringOrExpired.length ? (
        <EmptyState
          title="No documents expiring within 30 days"
          description="All active policies have valid-until dates more than 30 days away."
        />
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Document</TableHeaderCell>
                <TableHeaderCell>Service</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Valid until</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {expiringOrExpired.map((doc) => {
                const diffDays = doc.valid_until
                  ? Math.ceil((new Date(doc.valid_until).getTime() - nowMs) / 86400000)
                  : 0;
                return (
                  <TableRow key={doc.id}>
                    <TableCell className="font-medium">{doc.title}</TableCell>
                    <TableCell>{doc.service_name}</TableCell>
                    <TableCell>
                      {doc.status === "EXPIRED" || diffDays <= 0 ? (
                        <Badge tone="danger">Expired</Badge>
                      ) : diffDays <= 7 ? (
                        <Badge tone="warn">Expires in {diffDays}d</Badge>
                      ) : (
                        <Badge tone="warn">Expires in {diffDays}d</Badge>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums text-[13px]">
                      {doc.valid_until ? formatDate(doc.valid_until) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setReplaceDoc(doc)}
                        >
                          Replace
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setExtendDoc(doc)}
                        >
                          Extend
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => reindexMutation.mutate(doc.id)}
                        >
                          Re-index
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={Boolean(extendDoc)} onOpenChange={(o) => !o && setExtendDoc(null)}>
        <DialogContent
          title={`Extend "${extendDoc?.title ?? ""}"`}
          description="Confirm that the underlying agency policy has been reviewed and remains unchanged before extending."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              extendMutation.mutate();
            }}
            className="space-y-4"
          >
            <Input
              label="New valid-until date"
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              required
            />
            <Textarea
              label="Written reason (recorded in audit log)"
              placeholder="Policy checked against 2026 municipal tariff; no changes required."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setExtendDoc(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={extendMutation.isPending}>
                Extend expiry
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(replaceDoc)} onOpenChange={(o) => !o && setReplaceDoc(null)}>
        <DialogContent
          title={`Replace "${replaceDoc?.title ?? ""}"`}
          description="Upload a new version without downtime. Old chunks stay live until the new version finishes indexing."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              replaceMutation.mutate();
            }}
            className="space-y-4"
          >
            <Input
              label="Replacement file"
              type="file"
              accept=".pdf,.docx,.md,.txt,.html"
            />
            <Input
              label="New valid-until date"
              type="date"
              value={replaceDate}
              onChange={(e) => setReplaceDate(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReplaceDoc(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={replaceMutation.isPending}>
                Upload new version
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ExpiryPage() {
  return (
    <RoleGuard section="expiry">
      <ExpiryContent />
    </RoleGuard>
  );
}
