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
  Textarea,
  useToast,
} from "@/ui";

const STAGES: DocumentItem["status"][] = [
  "UPLOADED",
  "SCANNING",
  "PARSING",
  "CHUNKING",
  "EMBEDDING",
  "INDEXED",
];

function KnowledgeContent() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [search, setSearch] = React.useState("");
  const [serviceFilter, setServiceFilter] = React.useState("ALL");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);

  // Upload dialog state
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadTitle, setUploadTitle] = React.useState("");
  const [uploadService, setUploadService] = React.useState("svc_mw_bill");
  const [uploadType, setUploadType] = React.useState<DocumentItem["doc_type"]>("POLICY");
  const [uploadValidUntil, setUploadValidUntil] = React.useState("2027-06-30");
  const [simulateFail, setSimulateFail] = React.useState(false);
  const [progressStage, setProgressStage] = React.useState<string | null>(null);

  // FAQ import state
  const [faqOpen, setFaqOpen] = React.useState(false);
  const [faqCsv, setFaqCsv] = React.useState(
    "question,answer,service\nHow do I request a waiver?,One waiver per 12 months is allowed.,Billing dispute"
  );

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
    queryKey: ["documents", serviceFilter, search],
    queryFn: () => apiClient.listDocuments({ service: serviceFilter, q: search }),
  });

  const uploadMutation = useMutation({
    mutationFn: () =>
      apiClient.uploadDocument({
        title: uploadTitle,
        service_id: uploadService,
        doc_type: uploadType,
        valid_until: uploadValidUntil ? new Date(uploadValidUntil).toISOString() : null,
        simulate_failure: simulateFail,
      }),
    onSuccess: (doc) => {
      if (doc.status === "FAILED") {
        setProgressStage("FAILED");
      } else {
        let idx = 0;
        setProgressStage(STAGES[0]);
        const timer = window.setInterval(() => {
          idx += 1;
          if (idx >= STAGES.length) {
            window.clearInterval(timer);
            setProgressStage(null);
            setUploadOpen(false);
            setUploadTitle("");
            queryClient.invalidateQueries({ queryKey: ["documents"] });
            notify({ title: "Document indexed", description: doc.title, tone: "success" });
          } else {
            setProgressStage(STAGES[idx]);
          }
        }, 120);
      }
      queryClient.invalidateQueries({ queryKey: ["documents"] });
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
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: "Document deleted" });
    },
  });

  const faqMutation = useMutation({
    mutationFn: () => apiClient.importFaqCsv({ csv_text: faqCsv, service_id: uploadService }),
    onSuccess: (res) => {
      setFaqOpen(false);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      notify({ title: `Imported ${res.imported_count} FAQ pairs`, tone: "success" });
    },
  });

  const serviceMutation = useMutation({
    mutationFn: () =>
      apiClient.createService({
        name: newSvcName,
        description: newSvcDesc,
        eligibility: newSvcElig,
        links: [],
        in_scope: true,
      }),
    onSuccess: () => {
      setNewSvcName("");
      setNewSvcDesc("");
      setNewSvcElig("");
      queryClient.invalidateQueries({ queryKey: ["services"] });
      notify({ title: "Service added", tone: "success" });
    },
  });

  function downloadTemplate() {
    const blob = new Blob(["question,answer,service\n"], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "faq-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Knowledge base</h1>
          <p className="text-[14px] text-[var(--text-muted)]">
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
              description="Upload question,answer,service rows. Download the template to match required headers."
            >
              <div className="space-y-4">
                <Button variant="ghost" size="sm" onClick={downloadTemplate}>
                  Download CSV template
                </Button>
                <Textarea
                  label="CSV content"
                  rows={5}
                  value={faqCsv}
                  onChange={(e) => setFaqCsv(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="primary" onClick={() => faqMutation.mutate()}>
                    Import FAQ
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
            <DialogTrigger asChild>
              <Button variant="primary" size="sm">
                <Upload className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Upload document</span>
              </Button>
            </DialogTrigger>
            <DialogContent
              title="Upload service document"
              description="Accepted formats: text PDF, DOCX, Markdown, TXT, HTML. Max 20 MB."
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  uploadMutation.mutate();
                }}
                className="space-y-4"
              >
                <div
                  className="rounded-[var(--radius-table)] border border-dashed border-[var(--rule)] bg-[var(--surface)] p-4 text-center text-[13px] text-[var(--text-muted)]"
                >
                  <label className="cursor-pointer font-medium text-[var(--accent)] hover:underline">
                    Choose a file
                    <input
                      type="file"
                      className="sr-only"
                      accept=".pdf,.docx,.md,.txt,.html,.csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f && !uploadTitle) {
                          setUploadTitle(f.name.replace(/\.[^.]+$/, ""));
                        }
                      }}
                    />
                  </label>{" "}
                  or enter document metadata below.
                </div>

                <Input
                  label="Document title"
                  placeholder="Water Meter Replacement Policy 2026"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  required
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Service"
                    value={uploadService}
                    onValueChange={setUploadService}
                    options={
                      servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []
                    }
                  />
                  <Select
                    label="Document type"
                    value={uploadType}
                    onValueChange={(v) => setUploadType(v as DocumentItem["doc_type"])}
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

                <label className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                  <input
                    type="checkbox"
                    checked={simulateFail}
                    onChange={(e) => setSimulateFail(e.target.checked)}
                  />
                  <span>Simulate scanned PDF failure (NEEDS_OCR)</span>
                </label>

                {progressStage ? (
                  <div className="rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-[13px]">
                    Current stage: <strong>{progressStage}</strong>
                  </div>
                ) : null}

                <div className="flex justify-end gap-2">
                  <Button type="submit" variant="primary" disabled={uploadMutation.isPending}>
                    Upload and index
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
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <div className="w-64">
                <Input
                  label="Search title"
                  placeholder="Filter documents…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="w-48">
                <Select
                  label="Service"
                  value={serviceFilter}
                  onValueChange={setServiceFilter}
                  options={[
                    { value: "ALL", label: "All services" },
                    ...(servicesData?.items.map((s) => ({ value: s.id, label: s.name })) ?? []),
                  ]}
                />
              </div>
            </div>

            {selectedIds.length > 0 ? (
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-[var(--text-muted)]">
                  {selectedIds.length} selected
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => selectedIds.forEach((id) => reindexMutation.mutate(id))}
                >
                  Re-index selected
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => selectedIds.forEach((id) => deleteMutation.mutate(id))}
                >
                  Delete selected
                </Button>
              </div>
            ) : null}
          </div>

          {isLoading ? (
            <p className="text-[14px] text-[var(--text-muted)]">Loading documents…</p>
          ) : isError ? (
            <div className="rounded-[var(--radius-table)] border border-[var(--rule)] p-6">
              <p className="text-[14px] text-[var(--danger)]">Unable to load documents.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          ) : !docsData?.items.length ? (
            <EmptyState
              title="No documents uploaded"
              description="Upload your agency's service policies and guides so the engine can verify answers."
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
                    <TableHeaderCell className="w-8">
                      <span className="sr-only">Select</span>
                    </TableHeaderCell>
                    <TableHeaderCell>Title</TableHeaderCell>
                    <TableHeaderCell>Service</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Version</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Valid until</TableHeaderCell>
                    <TableHeaderCell>Chunks</TableHeaderCell>
                    <TableHeaderCell>Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {docsData.items.map((doc) => (
                    <React.Fragment key={doc.id}>
                      <TableRow>
                        <TableCell>
                          <input
                            type="checkbox"
                            aria-label={`Select ${doc.title}`}
                            checked={selectedIds.includes(doc.id)}
                            onChange={(e) => {
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, doc.id]
                                  : prev.filter((id) => id !== doc.id)
                              );
                            }}
                          />
                        </TableCell>
                        <TableCell className="font-medium">{doc.title}</TableCell>
                        <TableCell>{doc.service_name}</TableCell>
                        <TableCell>{doc.doc_type}</TableCell>
                        <TableCell className="tabular-nums">v{doc.version}</TableCell>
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
                        <TableCell className="tabular-nums text-[13px] text-[var(--text-muted)]">
                          {doc.valid_until ? formatDate(doc.valid_until) : "No expiry"}
                        </TableCell>
                        <TableCell className="tabular-nums">{doc.chunk_count}</TableCell>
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
                      {doc.status === "FAILED" && doc.failure_reason ? (
                        <TableRow className="bg-[var(--danger-bg)]/40">
                          <TableCell colSpan={9} className="text-[13px] text-[var(--danger)]">
                            <strong>Failure:</strong> {doc.failure_reason}{" "}
                            <span className="text-[var(--ink)]">{doc.failure_hint}</span>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </React.Fragment>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </TabsContent>

        <TabsContent value="services" className="space-y-6 pt-4">
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Service</TableHeaderCell>
                  <TableHeaderCell>Description</TableHeaderCell>
                  <TableHeaderCell>Eligibility</TableHeaderCell>
                  <TableHeaderCell>Scope</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(servicesData?.items ?? []).map((svc) => (
                  <TableRow key={svc.id}>
                    <TableCell className="font-medium">{svc.name}</TableCell>
                    <TableCell className="text-[var(--text-muted)]">{svc.description}</TableCell>
                    <TableCell className="text-[var(--text-muted)]">{svc.eligibility}</TableCell>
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
            className="max-w-[540px] space-y-3 rounded-[var(--radius-table)] border border-[var(--rule)] p-4"
          >
            <h2 className="text-[16px] font-semibold">Add service</h2>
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
            <Button type="submit" variant="secondary" disabled={serviceMutation.isPending}>
              Add service
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent
          title={`Delete "${deleteTarget?.title ?? ""}"`}
          description="This permanently removes the document, its chunks, vector embeddings, and stored original file. This action cannot be undone."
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
