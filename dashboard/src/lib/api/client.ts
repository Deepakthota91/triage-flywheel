import type {
  ApiErrorBody,
  ApiKeySummary,
  CoverageGapItem,
  DocumentItem,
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

let inMemoryCsrfToken = "";

export function setCsrfToken(token: string) {
  inMemoryCsrfToken = token;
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
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && inMemoryCsrfToken) {
    headers.set("X-CSRF-Token", inMemoryCsrfToken);
  }

  const res = await fetch(path, {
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
    const err = data as (ApiErrorBody & { detail?: string }) | null;
    throw new ApiError(
      res.status,
      err?.error?.code ?? "REQUEST_FAILED",
      err?.error?.message ?? err?.detail ?? "Request failed. Try again.",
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
  login: async (payload: { email: string; password: string }) => {
    const res = await request<{
      csrf_token: string;
      tenant_id: string;
      role: UserProfile["role"];
    }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.csrf_token) setCsrfToken(res.csrf_token);
    return res;
  },
  signup: (payload: {
    agency_name: string;
    email: string;
    password: string;
  }) =>
    request<{
      tenant_id: string;
      verification_token: string;
      status: string;
    }>("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  verifyEmail: (verification_token: string) =>
    request<{
      status: string;
      tenant_id: string;
      api_key: string;
      prefix: string;
    }>("/api/v1/auth/verify", {
      method: "POST",
      body: JSON.stringify({ verification_token }),
    }),
  logout: async () => {
    await request<void>("/api/v1/auth/logout", { method: "POST" });
    setCsrfToken("");
  },

  // Dashboard Overview (live FastAPI /v1/stats/overview)
  getOverviewStats: () => request<OverviewStats>("/api/v1/stats/overview"),

  // Tickets (live FastAPI /v1/tickets)
  listTickets: () =>
    request<{ items: TicketItem[] }>("/api/v1/tickets"),
  getTicket: (id: string) =>
    request<TicketItem>(`/api/v1/tickets/${encodeURIComponent(id)}`),

  // Queue & HITL (live FastAPI /v1/escalations)
  listQueue: () =>
    request<{ items: TicketItem[] }>("/api/v1/escalations"),
  claimTicket: (id: string) =>
    request<TicketItem>(
      `/api/v1/escalations/${encodeURIComponent(id)}/claim`,
      { method: "POST" }
    ),
  releaseTicket: (id: string) =>
    request<TicketItem>(
      `/api/v1/escalations/${encodeURIComponent(id)}/release`,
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
      `/api/v1/escalations/${encodeURIComponent(id)}/resolve`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  // Knowledge base & Expiry (live FastAPI /v1/documents & /v1/services)
  listDocuments: () =>
    request<{ items: DocumentItem[] }>("/api/v1/documents"),
  uploadDocument: (formData: FormData) =>
    request<DocumentItem>("/api/v1/documents", {
      method: "POST",
      body: formData,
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
  importFaqCsv: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ document_id: string; status: string }>(
      "/api/v1/faq/import",
      {
        method: "POST",
        body: fd,
      }
    );
  },
  listServices: () =>
    request<{ items: ServiceItem[] }>("/api/v1/services"),
  createService: (payload: Omit<ServiceItem, "id">) =>
    request<ServiceItem>("/api/v1/services", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Coverage
  listCoverageGaps: () =>
    request<{ items: CoverageGapItem[] }>("/api/v1/stats/coverage-gaps"),

  // Runbooks
  listRunbooks: () =>
    request<{ items: RunbookDraft[] }>("/api/v1/runbooks"),
  approveRunbook: (id: string) =>
    request<{ id: string; status: string }>(
      `/api/v1/runbooks/${encodeURIComponent(id)}/approve`,
      { method: "POST" }
    ),
  rejectRunbook: (id: string) =>
    request<{ id: string; status: string }>(
      `/api/v1/runbooks/${encodeURIComponent(id)}/reject`,
      { method: "POST" }
    ),

  // Settings (live FastAPI /v1/config, /v1/staff, /v1/keys, /v1/webhooks)
  getConfig: () => request<TenantSettings>("/api/v1/config"),
  updateConfig: (payload: TenantSettings) =>
    request<TenantSettings>("/api/v1/config", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listStaff: () => request<{ items: StaffMember[] }>("/api/v1/staff"),
  inviteStaff: (payload: {
    email: string;
    role: "ADMIN" | "RESOLVER" | "VIEWER";
    password?: string;
  }) =>
    request<StaffMember>("/api/v1/staff", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listKeys: () => request<{ items: ApiKeySummary[] }>("/api/v1/keys"),
  createApiKey: (payload: { name: string; scopes: string[] }) =>
    request<{ key: ApiKeySummary; full_key: string }>("/api/v1/keys", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  rotateApiKey: (id: string) =>
    request<{ id: string; prefix: string; api_key: string }>(
      `/api/v1/keys/${encodeURIComponent(id)}/rotate`,
      { method: "POST" }
    ),
  revokeApiKey: (id: string) =>
    request<{ id: string; revoked: boolean }>(
      `/api/v1/keys/${encodeURIComponent(id)}/revoke`,
      { method: "POST" }
    ),
  listWebhooks: () => request<{ items: WebhookEndpoint[] }>("/api/v1/webhooks"),
  listWebhookDeliveries: () =>
    request<{ items: WebhookDelivery[] }>("/api/v1/webhooks/deliveries"),
  createWebhook: (payload: { url: string; events: string[] }) =>
    request<{ id: string; url: string; secret: string }>("/api/v1/webhooks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteAllTenantData: () =>
    request<{ receipt_id: string; status: string }>("/api/v1/tenant", {
      method: "DELETE",
    }),

  // Test Console (real POST /v1/tickets)
  runTestQuery: (payload: { subject: string; body: string; service_hint?: string }) =>
    request<{ ticket_id: string; status: string; tier?: string }>(
      "/api/v1/tickets",
      {
        method: "POST",
        body: JSON.stringify({
          external_id: `console-${Date.now()}`,
          customer_ref: "console-admin",
          subject: payload.subject,
          body: payload.body,
          channel: "web",
          service_hint: payload.service_hint,
        }),
      }
    ),
};
