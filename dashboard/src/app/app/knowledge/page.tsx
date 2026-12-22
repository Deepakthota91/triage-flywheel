"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import type { DocumentItem } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { RoleGuard } from "@/dashboard/role-guard";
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

function KnowledgeContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [search, setSearch] = React.useState("");

  // Upload dialog state (real multipart FormData)
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadFile, setUploadFile] = React.useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = React.useState("");
  const [uploadService, setUploadService] = React.useState("");
  const [uploadType, setUploadType] = React.useState("POLICY");
  const [uploadValidUntil, setUploadValidUntil] = React.useState("");

  // FAQ import state
  const [faqOpen, setFaqOpen] = React.useState(false);
  const [faqFile, setFaqFile] = React.useState<File | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = React.useState<DocumentItem | null>(null);

  // New service state
  const [newSvcName, setNewSvcName] = React.useState("");
  const [newSvcDesc, setNewSvcDesc] = React.useState("");
  const [newSvcElig, setNewSvcElig] = React.useState("");

  const { data: servicesData } = useQuery({
    queryKey: ["services"],
    queryFn: () => apiClient.listServices(),
  });

  const { data: docsData, isLoading, isError, refetch } = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiClient.listDocuments(),
  });

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!uploadFile) throw new Error("Select a file to upload.");
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("title", uploadTitle || uploadFile.name);
      fd.append("doc_type", uploadType);
      if (uploadService) fd.append("service_id", uploadService);
      if (uploadValidUntil) fd.append("valid_until", new Date(uploadValidUntil).toISOString());
      return apiClient.uploadDocument(fd);
    },
    onSuccess: () => {
      setUploadOpen(false);
      setUploadFile(null);
      setUploadTitle("");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Document uploaded", description: "Queued for ingestion.", tone: "success" });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: (id: string) => apiClient.reindexDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Re-index queued", tone: "success" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.deleteDocument(id),
    onSuccess: () => {
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Document deleted" });
    },
  });

  const faqMutation = useMutation({
    mutationFn: () => {
      if (!faqFile) throw new Error("Select a CSV file.");
      return apiClient.importFaqCsv(faqFile);
    },
    onSuccess: () => {
      setFaqOpen(false);
      setFaqFile(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "FAQ CSV queued for import", tone: "success" });
    },
  });

  const serviceMutation = useMutation({
    mutationFn: () =>
      apiClient.createService({
        name: newSvcName,
        description: newSvcDesc,
        eligibility: newSvcElig,
        in_scope: true,
      }),
    onSuccess: () => {
      setNewSvcName("");
      setNewSvcDesc("");
      setNewSvcElig("");
      queryClient.invalidateQueries({ queryKey: ["services"] });
      notify({ title: "Service created", tone: "success" });
    },
  });

  const filteredDocs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return (docsData?.items ?? []).filter((d) => !q || d.title.toLowerCase().includes(q));
  }, [docsData, search]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Knowledge base</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Manage service documents, ingestion status, and your agency service catalog.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Dialog open={faqOpen} onOpenChange={setFaqOpen}>
            <DialogTrigger asChild>
              <Button variant="secondary" size="sm">Import FAQ CSV</Button>
            </DialogTrigger>
            <DialogContent
              title="Import FAQ CSV"
              description="Upload a CSV file with columns: question,answer,service."
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  faqMutation.mutate();
                }}
                className="space-y-4"
              >
                <Input
                  label="FAQ CSV file"
                  type="file"
                  accept=".csv"
                  onChange={(e) => setFaqFile(e.target.files?.[0] ?? null)}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button type="submit" variant="primary" disabled={!faqFile || faqMutation.isPending}>
                    Import FAQ
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
            <DialogTrigger asChild>
              <Button variant="primary" size="sm">
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Upload document</span>
              </Button>
            </DialogTrigger>
            <DialogContent
              title="Upload service document"
              description="Accepted: text PDF, DOCX, Markdown, TXT, HTML (max 20 MB)."
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  uploadMutation.mutate();
                }}
                className="space-y-4"
              >
                <Input
                  label="File"
                  type="file"
                  accept=".pdf,.docx,.md,.txt,.html"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadFile(f);
                    if (f && !uploadTitle) setUploadTitle(f.name.replace(/\.[^.]+$/, ""));
                  }}
                  required
                />
                <Input
                  label="Document title"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  required
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Service"
                    value={uploadService}
                    onValueChange={setUploadService}
                    placeholder="Optional service"
                    options={
                      servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []
                    }
                  />
                  <Select
                    label="Document type"
                    value={uploadType}
                    onValueChange={setUploadType}
                    options={[
                      { value: "POLICY", label: "Policy" },
                      { value: "GUIDE", label: "Guide" },
                      { value: "PROCEDURE", label: "Procedure" },
                      { value: "FAQ", label: "FAQ" },
                    ]}
                  />
                </div>
                <Input
                  label="Valid until (optional)"
                  type="date"
                  value={uploadValidUntil}
                  onChange={(e) => setUploadValidUntil(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button type="submit" variant="primary" disabled={!uploadFile || uploadMutation.isPending}>
                    {uploadMutation.isPending ? "Uploading…" : "Upload and index"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <Tabs defaultValue="documents">
        <TabsList>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
        </TabsList>

        <TabsContent value="documents" className="space-y-4 pt-4">
          <div className="w-72">
            <Input
              label="Search documents"
              placeholder="Filter by title…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {isLoading ? (
            <p className="text-[13px] text-[var(--text-muted)]">Loading documents…</p>
          ) : isError ? (
            <div className="rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-6">
              <p className="text-[13px] text-[var(--danger)]">Unable to load documents.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          ) : !filteredDocs.length ? (
            <EmptyState
              title="No documents uploaded"
              description="Upload your agency's policies and guides so answers stay grounded."
              action={
                <Button variant="primary" onClick={() => setUploadOpen(true)}>
                  Upload document
                </Button>
              }
            />
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Title</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Version</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Valid until</TableHeaderCell>
                    <TableHeaderCell>Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredDocs.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium">{doc.title}</TableCell>
                      <TableCell>{doc.doc_type}</TableCell>
                      <TableCell className="tabular-nums">v{doc.current_version}</TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            doc.status === "INDEXED"
                              ? "success"
                              : doc.status === "FAILED" || doc.status === "EXPIRED"
                                ? "danger"
                                : "warn"
                          }
                        >
                          {doc.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="tabular-nums text-[12.5px] text-[var(--text-muted)]">
                        {doc.valid_until ? formatDate(doc.valid_until) : "No expiry"}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => reindexMutation.mutate(doc.id)}
                          >
                            Re-index
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(doc)}
                          >
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </TabsContent>

        <TabsContent value="services" className="grid gap-6 pt-4 lg:grid-cols-[1fr_360px]">
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Service</TableHeaderCell>
                  <TableHeaderCell>Description</TableHeaderCell>
                  <TableHeaderCell>Scope</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(servicesData?.items ?? []).map((svc) => (
                  <TableRow key={svc.id}>
                    <TableCell className="font-medium">{svc.name}</TableCell>
                    <TableCell className="text-[var(--text-muted)]">{svc.description}</TableCell>
                    <TableCell>
                      <Badge tone={svc.in_scope ? "success" : "neutral"}>
                        {svc.in_scope ? "In scope" : "Out of scope"}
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
              serviceMutation.mutate();
            }}
            className="space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--panel)] p-4 shadow-[var(--shadow-card)]"
          >
            <h2 className="text-[14px] font-semibold">Add service</h2>
            <Input
              label="Service name"
              value={newSvcName}
              onChange={(e) => setNewSvcName(e.target.value)}
              required
            />
            <Input
              label="Description"
              value={newSvcDesc}
              onChange={(e) => setNewSvcDesc(e.target.value)}
              required
            />
            <Input
              label="Eligibility"
              value={newSvcElig}
              onChange={(e) => setNewSvcElig(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" className="w-full" disabled={serviceMutation.isPending}>
              Add service
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent
          title={`Delete "${deleteTarget?.title ?? ""}"`}
          description="Removes the document, chunks, vectors, and stored file permanently. This cannot be undone."
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
            >
              Delete document
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function KnowledgePage() {
  return (
    <RoleGuard section="knowledge">
      <KnowledgeContent />
    </RoleGuard>
  );
}
