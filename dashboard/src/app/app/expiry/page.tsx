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
  const [newDate, setNewDate] = React.useState("");
  const [reason, setReason] = React.useState("");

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

  const reindexMutation = useMutation({
    mutationFn: (id: string) => apiClient.reindexDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Re-index queued", tone: "success" });
    },
  });

  const nowMs = Date.now();
  const expiringOrExpired = (data?.items ?? []).filter((d) => {
    if (d.status === "EXPIRED") return true;
    if (!d.valid_until) return false;
    const diffDays = (new Date(d.valid_until).getTime() - nowMs) / 86400000;
    return diffDays <= 30;
  });

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[20px] font-semibold tracking-tight">Document expiry</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Documents expiring within 30 days or already expired. Expired documents are blocked at query time.
        </p>
      </header>

      {isLoading ? (
        <p className="text-[13px] text-[var(--text-muted)]">Checking expiry dates…</p>
      ) : !expiringOrExpired.length ? (
        <EmptyState
          title="No documents expiring within 30 days"
          description="All active documents have valid-until dates more than 30 days out."
        />
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Document</TableHeaderCell>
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
                    <TableCell>
                      {doc.status === "EXPIRED" || diffDays <= 0 ? (
                        <Badge tone="danger">Expired</Badge>
                      ) : (
                        <Badge tone="warn">Expires in {diffDays}d</Badge>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums text-[12.5px]">
                      {doc.valid_until ? formatDate(doc.valid_until) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="secondary" size="sm" onClick={() => setExtendDoc(doc)}>
                          Extend
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => reindexMutation.mutate(doc.id)}>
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
          description="Check the policy before extending to confirm it remains current."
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
              label="Written reason"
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
