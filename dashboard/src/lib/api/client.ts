import type {
  ApiErrorBody,
  ApiKeySummary,
  CoverageGapItem,
  DocumentItem,
  OperatorTenantSummary,
  OverviewStats,
  PlatformStatusResponse,
  RunbookDraft,
  ServiceItem,
  StaffMember,
  TenantSettings,
  TicketItem,
  UserProfile,
  WebhookDelivery,
  WebhookEndpoint,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  requestId: string;

  constructor(status: number, code: string, message: string, requestId: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

function getCsrfTokenFromMeta(): string {
  if (typeof document === "undefined") return "";
  const meta = document.querySelector('meta[name="csrf-token"]');
  return meta?.getAttribute("content") ?? "csrf-session-token";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    headers.set("X-CSRF-Token", getCsrfTokenFromMeta());
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const err = data as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      err?.error?.code ?? "REQUEST_FAILED",
      err?.error?.message ?? "Request failed. Try again.",
      err?.error?.request_id ?? "req_unknown"
    );
  }

  return data as T;
}

export const apiClient = {
  // Public
  getPlatformStatus: () => request<PlatformStatusResponse>("/api/v1/status"),

  // Auth
  getSession: () => request<{ user: UserProfile }>("/api/v1/auth/session"),
  login: (payload: { email: string; password: string }) =>
    request<{ user: UserProfile }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  signup: (payload: {
    agency_name: string;
    email: string;
    password: string;
  }) =>
    request<{ message: string; verification_email: string }>(
      "/api/v1/auth/signup",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  verifyEmail: (token: string) =>
    request<{
      verified: boolean;
      initial_api_key: string;
      prefix: string;
    }>("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  requestPasswordReset: (email: string) =>
    request<{ message: string }>("/api/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  logout: () =>
    request<void>("/api/v1/auth/logout", {
      method: "POST",
    }),

  // Dashboard Overview
  getOverviewStats: (params: { range: string; service: string }) => {
    const qs = new URLSearchParams(params).toString();
    return request<OverviewStats>(`/api/v1/dashboard/stats?${qs}`);
  },

  // Tickets
  listTickets: (params: {
    page?: number;
    page_size?: number;
    tier?: string;
    status?: string;
    service?: string;
    sentiment?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "ALL") {
        qs.set(k, String(v));
      }
    });
    return request<{
      items: TicketItem[];
      total: number;
      page: number;
      page_size: number;
    }>(`/api/v1/dashboard/tickets?${qs.toString()}`);
  },
  getTicket: (id: string) =>
    request<TicketItem>(`/api/v1/dashboard/tickets/${encodeURIComponent(id)}`),

  // Queue & HITL
  listQueue: (params: { tier?: string; service?: string; sentiment?: string }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== "ALL") qs.set(k, v);
    });
    return request<{ items: TicketItem[] }>(
      `/api/v1/dashboard/queue?${qs.toString()}`
    );
  },
  claimTicket: (id: string) =>
    request<TicketItem>(
      `/api/v1/dashboard/queue/${encodeURIComponent(id)}/claim`,
      { method: "POST" }
    ),
  releaseTicket: (id: string) =>
    request<TicketItem>(
      `/api/v1/dashboard/queue/${encodeURIComponent(id)}/release`,
      { method: "POST" }
    ),
  resolveTicket: (
    id: string,
    payload: {
      reply: string;
      root_cause: string;
      fix_steps: string;
      category: string;
      outcome: "EFFECTIVE" | "INEFFECTIVE";
    }
  ) =>
    request<TicketItem>(
      `/api/v1/dashboard/queue/${encodeURIComponent(id)}/resolve`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  // Knowledge base & Expiry
  listDocuments: (params?: { status?: string; service?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v && v !== "ALL") qs.set(k, v);
      });
    }
    return request<{ items: DocumentItem[] }>(
      `/api/v1/documents?${qs.toString()}`
    );
  },
  uploadDocument: (payload: {
    title: string;
    service_id: string;
    doc_type: DocumentItem["doc_type"];
    valid_until: string | null;
    simulate_failure?: boolean;
  }) =>
    request<DocumentItem>("/api/v1/documents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  replaceDocument: (
    id: string,
    payload: { valid_until: string | null; title?: string }
  ) =>
    request<DocumentItem>(`/api/v1/documents/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  extendDocument: (
    id: string,
    payload: { valid_until: string; reason: string }
  ) =>
    request<DocumentItem>(
      `/api/v1/documents/${encodeURIComponent(id)}/extend`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  reindexDocument: (id: string) =>
    request<DocumentItem>(
      `/api/v1/documents/${encodeURIComponent(id)}/reindex`,
      { method: "POST" }
    ),
  deleteDocument: (id: string) =>
    request<void>(`/api/v1/documents/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  importFaqCsv: (payload: { csv_text: string; service_id: string }) =>
    request<{ imported_count: number; document_id: string }>(
      "/api/v1/faq/import",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  listServices: () =>
    request<{ items: ServiceItem[] }>("/api/v1/dashboard/services"),
  createService: (payload: Omit<ServiceItem, "id">) =>
    request<ServiceItem>("/api/v1/dashboard/services", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Coverage
  listCoverageGaps: () =>
    request<{ items: CoverageGapItem[] }>("/api/v1/dashboard/coverage"),

  // Runbooks
  listRunbooks: () =>
    request<{ items: RunbookDraft[] }>("/api/v1/dashboard/runbooks"),
  updateRunbook: (
    id: string,
    payload: {
      action: "APPROVE" | "REJECT" | "EDIT";
      steps?: string[];
      do_not?: string[];
    }
  ) =>
    request<RunbookDraft>(
      `/api/v1/dashboard/runbooks/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  // Settings
  getSettings: () =>
    request<{
      config: TenantSettings;
      staff: StaffMember[];
      keys: ApiKeySummary[];
      webhooks: WebhookEndpoint[];
      deliveries: WebhookDelivery[];
    }>("/api/v1/dashboard/settings"),
  updateConfig: (payload: TenantSettings) =>
    request<TenantSettings>("/api/v1/config", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  inviteStaff: (payload: {
    name: string;
    email: string;
    role: "ADMIN" | "RESOLVER" | "VIEWER";
  }) =>
    request<StaffMember>("/api/v1/dashboard/staff", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createApiKey: (payload: { name: string; scopes: string[] }) =>
    request<{ key: ApiKeySummary; full_key: string }>("/api/v1/dashboard/keys", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  rotateApiKey: (id: string, graceHours: number) =>
    request<{ key: ApiKeySummary; full_key: string }>(
      `/api/v1/dashboard/keys/${encodeURIComponent(id)}/rotate`,
      {
        method: "POST",
        body: JSON.stringify({ grace_hours: graceHours }),
      }
    ),
  revokeApiKey: (id: string) =>
    request<ApiKeySummary>(
      `/api/v1/dashboard/keys/${encodeURIComponent(id)}/revoke`,
      { method: "POST" }
    ),
  createWebhook: (payload: { url: string; events: string[] }) =>
    request<{ webhook: WebhookEndpoint; signing_secret: string }>(
      "/api/v1/dashboard/webhooks",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  testWebhook: (id: string) =>
    request<WebhookDelivery>(
      `/api/v1/dashboard/webhooks/${encodeURIComponent(id)}/test`,
      { method: "POST" }
    ),
  deleteAllTenantData: (confirmationText: string) =>
    request<{ scheduled_deletion_at: string; receipt_id: string }>(
      "/api/v1/dashboard/tenant-delete",
      {
        method: "POST",
        body: JSON.stringify({ confirmation: confirmationText }),
      }
    ),

  // Test Console
  runTestQuery: (payload: { subject: string; body: string; service_hint?: string }) =>
    request<{
      ticket_id: string;
      tier: "LOW" | "MODERATE" | "HARD";
      status: string;
      answer: string | null;
      citations: { title: string; section: string }[];
    }>("/api/v1/dashboard/test-console", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Operator
  listOperatorTenants: () =>
    request<{ items: OperatorTenantSummary[] }>("/api/v1/operator/tenants"),
  toggleTenantStatus: (id: string, status: "ACTIVE" | "SUSPENDED") =>
    request<OperatorTenantSummary>(
      `/api/v1/operator/tenants/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    ),
};
