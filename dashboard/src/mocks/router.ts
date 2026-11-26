import type {
  ApiKeySummary,
  DocumentItem,
  OverviewStats,
  ServiceItem,
  StaffMember,
  TenantSettings,
  TicketItem,
  UserProfile,
} from "@/lib/api/types";
import {
  SEED_COVERAGE_GAPS,
  SEED_DOCUMENTS,
  SEED_OPERATOR_TENANTS,
  SEED_PLATFORM_STATUS,
  SEED_RUNBOOKS,
  SEED_SERVICES,
  SEED_SETTINGS,
  SEED_TICKETS,
  SEED_USERS,
} from "./seed";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

class MockStore {
  users = clone(SEED_USERS);
  services = clone(SEED_SERVICES);
  documents = clone(SEED_DOCUMENTS);
  tickets = clone(SEED_TICKETS);
  coverageGaps = clone(SEED_COVERAGE_GAPS);
  runbooks = clone(SEED_RUNBOOKS);
  settings = clone(SEED_SETTINGS);
  platformStatus = clone(SEED_PLATFORM_STATUS);
  operatorTenants = clone(SEED_OPERATOR_TENANTS);
  pendingSignups = new Map<string, { agency_name: string; email: string; password: string }>();

  reset() {
    this.users = clone(SEED_USERS);
    this.services = clone(SEED_SERVICES);
    this.documents = clone(SEED_DOCUMENTS);
    this.tickets = clone(SEED_TICKETS);
    this.coverageGaps = clone(SEED_COVERAGE_GAPS);
    this.runbooks = clone(SEED_RUNBOOKS);
    this.settings = clone(SEED_SETTINGS);
    this.platformStatus = clone(SEED_PLATFORM_STATUS);
    this.operatorTenants = clone(SEED_OPERATOR_TENANTS);
    this.pendingSignups.clear();
  }
}

const globalForMock = globalThis as unknown as { __tfMockStore?: MockStore };
export const mockStore = globalForMock.__tfMockStore ?? new MockStore();
globalForMock.__tfMockStore = mockStore;

export interface MockRequest {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  body?: unknown;
  user: UserProfile | null;
  headers?: Record<string, string | undefined>;
}

export interface MockResponse {
  status: number;
  body?: unknown;
  setSessionUser?: UserProfile | null;
}

function err(status: number, code: string, message: string): MockResponse {
  return {
    status,
    body: {
      error: {
        code,
        message,
        request_id: `req_${Math.random().toString(36).slice(2, 10)}`,
      },
    },
  };
}

function computeStats(tickets: TicketItem[], range: string, serviceId: string): OverviewStats {
  const days = range === "today" ? 1 : range === "7d" ? 7 : 30;
  const cutoff = new Date("2026-11-26T23:59:59Z").getTime() - days * 86400000;
  const filtered = tickets.filter((t) => {
    const matchRange = new Date(t.created_at).getTime() >= cutoff;
    const matchService = !serviceId || serviceId === "ALL" || t.service_id === serviceId;
    return matchRange && matchService;
  });

  const low = filtered.filter((t) => t.tier === "LOW").length;
  const moderate = filtered.filter((t) => t.tier === "MODERATE").length;
  const hard = filtered.filter((t) => t.tier === "HARD").length;
  const autoResolved = filtered.filter((t) => t.status === "AUTO_RESOLVED").length;
  const humanResolved = filtered.filter((t) => t.status === "HUMAN_RESOLVED").length;
  const unresolved = filtered.filter((t) => t.status === "UNRESOLVED").length;

  const automationRunning = filtered.filter((t) => t.status === "AUTOMATION_RUNNING").length;
  const waitingClient = filtered.filter((t) => t.status === "WAITING_CLIENT").length;
  const inHumanQueue = filtered.filter((t) => t.status === "IN_HUMAN_QUEUE").length;
  const claimed = filtered.filter((t) => t.status === "CLAIMED").length;
  const open = automationRunning + waitingClient + inHumanQueue + claimed;
  const escalated = filtered.filter((t) => t.tier === "HARD").length;

  const feedbackNegative = filtered.filter(
    (t) => t.status === "AUTO_RESOLVED" && t.feedback && !t.feedback.helpful
  ).length;

  const byDayMap = new Map<string, { low: number; moderate: number; hard: number }>();
  for (let d = days - 1; d >= 0; d--) {
    const dateKey = new Date(new Date("2026-11-26T12:00:00Z").getTime() - d * 86400000)
      .toISOString()
      .slice(0, 10);
    byDayMap.set(dateKey, { low: 0, moderate: 0, hard: 0 });
  }
  for (const t of filtered) {
    const dateKey = t.created_at.slice(0, 10);
    const bucket = byDayMap.get(dateKey);
    if (bucket) {
      if (t.tier === "LOW") bucket.low += 1;
      else if (t.tier === "MODERATE") bucket.moderate += 1;
      else bucket.hard += 1;
    }
  }

  const series_by_day = Array.from(byDayMap.entries()).map(([date, counts]) => ({
    date,
    ...counts,
  }));

  const resolvedTotal = autoResolved + humanResolved;
  return {
    raised: filtered.length,
    raised_by_tier: { low, moderate, hard },
    auto_resolved: autoResolved,
    human_resolved: humanResolved,
    open,
    open_by_status: {
      automation_running: automationRunning,
      waiting_client: waitingClient,
      in_human_queue: inHumanQueue,
      claimed,
    },
    escalated,
    unresolved,
    deflection_rate: filtered.length ? autoResolved / filtered.length : 0,
    reopen_rate: autoResolved ? feedbackNegative / autoResolved : 0,
    sla_compliance_rate: resolvedTotal ? Math.max(0.88, (resolvedTotal - 2) / resolvedTotal) : 1,
    sla_breaches: resolvedTotal > 10 ? 2 : 0,
    cost_per_ticket_usd: 0.014,
    median_resolution_seconds: { low: 4, moderate: 28, hard: 2520 },
    series_by_day,
    sentiment_counts: {
      positive: filtered.filter((t) => t.sentiment === "POSITIVE").length,
      neutral: filtered.filter((t) => t.sentiment === "NEUTRAL").length,
      frustrated: filtered.filter((t) => t.sentiment === "FRUSTRATED").length,
      angry: filtered.filter((t) => t.sentiment === "ANGRY").length,
    },
  };
}

export async function handleMockApi(req: MockRequest): Promise<MockResponse> {
  const path = req.pathname.replace(/^\/api/, "");
  const method = req.method.toUpperCase();

  if (req.headers?.["x-simulate-rate-limit"] === "1") {
    return err(429, "RATE_LIMITED", "Rate limit exceeded. Retry after 60 seconds.");
  }

  // Public status
  if (path === "/v1/status" && method === "GET") {
    return { status: 200, body: mockStore.platformStatus };
  }

  // Auth routes
  if (path === "/v1/auth/session" && method === "GET") {
    if (!req.user) return err(401, "UNAUTHENTICATED", "Session missing or expired.");
    return { status: 200, body: { user: req.user } };
  }

  if (path === "/v1/auth/login" && method === "POST") {
    const body = (req.body ?? {}) as { email?: string; password?: string };
    const found = mockStore.users.find(
      (u) => u.email.toLowerCase() === (body.email ?? "").trim().toLowerCase()
    );
    if (!found || found.password !== body.password) {
      return err(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    const { password: _pw, ...profile } = found;
    return { status: 200, body: { user: profile }, setSessionUser: profile };
  }

  if (path === "/v1/auth/signup" && method === "POST") {
    const body = (req.body ?? {}) as {
      agency_name?: string;
      email?: string;
      password?: string;
    };
    if (!body.agency_name || !body.email || !body.password) {
      return err(400, "VALIDATION_ERROR", "Agency name, email, and password are required.");
    }
    const token = `ver_${Math.random().toString(36).slice(2, 10)}`;
    mockStore.pendingSignups.set(token, {
      agency_name: body.agency_name,
      email: body.email,
      password: body.password,
    });
    return {
      status: 202,
      body: {
        message: "Verification email sent. Check your inbox to activate your agency.",
        verification_email: body.email,
      },
    };
  }

  if (path === "/v1/auth/verify-email" && method === "POST") {
    const body = (req.body ?? {}) as { token?: string };
    if (!body.token || body.token === "invalid") {
      return err(400, "INVALID_TOKEN", "Verification link is invalid or expired.");
    }
    const prefix = `tf_live_${Math.random().toString(36).slice(2, 10)}`;
    const fullKey = `${prefix}_${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
    return {
      status: 200,
      body: {
        verified: true,
        initial_api_key: fullKey,
        prefix,
      },
    };
  }

  if (path === "/v1/auth/reset-password" && method === "POST") {
    return {
      status: 200,
      body: {
        message: "If an account exists for that email, a reset link has been sent.",
      },
    };
  }

  if (path === "/v1/auth/logout" && method === "POST") {
    return { status: 204, setSessionUser: null };
  }

  // Operator routes: 404 for non-operators (including agency admins) to conceal existence
  if (path.startsWith("/v1/operator/")) {
    if (!req.user || req.user.role !== "OPERATOR") {
      return err(404, "NOT_FOUND", "The requested resource was not found.");
    }
    if (path === "/v1/operator/tenants" && method === "GET") {
      return { status: 200, body: { items: mockStore.operatorTenants } };
    }
    const tenantPatchMatch = path.match(/^\/v1\/operator\/tenants\/([^/]+)$/);
    if (tenantPatchMatch && method === "PATCH") {
      const id = tenantPatchMatch[1];
      const body = (req.body ?? {}) as { status?: "ACTIVE" | "SUSPENDED" };
      const target = mockStore.operatorTenants.find((t) => t.id === id);
      if (!target) return err(404, "NOT_FOUND", "Tenant not found.");
      if (body.status) target.status = body.status;
      return { status: 200, body: target };
    }
    return err(404, "NOT_FOUND", "Endpoint not found.");
  }

  // All remaining routes require an authenticated agency staff session
  if (!req.user || !req.user.tenant_id) {
    return err(401, "UNAUTHENTICATED", "Log in to access agency resources.");
  }

  const tenantId = req.user.tenant_id;
  const role = req.user.role;

  // Overview stats (ADMIN, RESOLVER, VIEWER)
  if (path === "/v1/dashboard/stats" && method === "GET") {
    const range = req.searchParams.get("range") ?? "30d";
    const service = req.searchParams.get("service") ?? "ALL";
    const tickets = mockStore.tickets[tenantId] ?? [];
    return { status: 200, body: computeStats(tickets, range, service) };
  }

  // Tickets list (ADMIN, RESOLVER, VIEWER)
  if (path === "/v1/dashboard/tickets" && method === "GET") {
    const page = Math.max(1, Number(req.searchParams.get("page") ?? "1"));
    const pageSize = Math.min(50, Math.max(1, Number(req.searchParams.get("page_size") ?? "15")));
    const tier = req.searchParams.get("tier");
    const status = req.searchParams.get("status");
    const service = req.searchParams.get("service");
    const sentiment = req.searchParams.get("sentiment");
    const q = (req.searchParams.get("q") ?? "").trim().toLowerCase();

    const all = (mockStore.tickets[tenantId] ?? []).filter((t) => {
      if (tier && t.tier !== tier) return false;
      if (status && t.status !== status) return false;
      if (service && t.service_id !== service) return false;
      if (sentiment && t.sentiment !== sentiment) return false;
      if (
        q &&
        !t.subject.toLowerCase().includes(q) &&
        !t.id.toLowerCase().includes(q) &&
        !t.customer_ref.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const start = (page - 1) * pageSize;
    return {
      status: 200,
      body: {
        items: all.slice(start, start + pageSize),
        total: all.length,
        page,
        page_size: pageSize,
      },
    };
  }

  const ticketDetailMatch = path.match(/^\/v1\/dashboard\/tickets\/([^/]+)$/);
  if (ticketDetailMatch && method === "GET") {
    const id = ticketDetailMatch[1];
    const found = (mockStore.tickets[tenantId] ?? []).find((t) => t.id === id);
    if (!found) return err(404, "NOT_FOUND", "Ticket not found.");
    return { status: 200, body: found };
  }

  // Human queue (ADMIN, RESOLVER only)
  if (path.startsWith("/v1/dashboard/queue")) {
    if (role === "VIEWER") {
      return err(403, "FORBIDDEN", "Viewers cannot access the human queue.");
    }
    const tenantTickets = mockStore.tickets[tenantId] ?? [];
    if (path === "/v1/dashboard/queue" && method === "GET") {
      const tier = req.searchParams.get("tier");
      const service = req.searchParams.get("service");
      const sentiment = req.searchParams.get("sentiment");
      const queueItems = tenantTickets
        .filter((t) => t.status === "IN_HUMAN_QUEUE" || t.status === "CLAIMED")
        .filter((t) => (!tier || t.tier === tier) && (!service || t.service_id === service) && (!sentiment || t.sentiment === sentiment))
        .sort((a, b) => new Date(a.sla_deadline).getTime() - new Date(b.sla_deadline).getTime());
      return { status: 200, body: { items: queueItems } };
    }

    const actionMatch = path.match(/^\/v1\/dashboard\/queue\/([^/]+)\/(claim|release|resolve)$/);
    if (actionMatch && method === "POST") {
      const [, id, action] = actionMatch;
      const ticket = tenantTickets.find((t) => t.id === id);
      if (!ticket) return err(404, "NOT_FOUND", "Ticket not found.");
      if (action === "claim") {
        ticket.status = "CLAIMED";
        ticket.claimed_by = req.user.name;
        ticket.claimed_at = new Date().toISOString();
        return { status: 200, body: ticket };
      }
      if (action === "release") {
        ticket.status = "IN_HUMAN_QUEUE";
        ticket.claimed_by = null;
        ticket.claimed_at = null;
        return { status: 200, body: ticket };
      }
      if (action === "resolve") {
        const body = (req.body ?? {}) as {
          reply?: string;
          root_cause?: string;
          fix_steps?: string;
          category?: string;
        };
        if (!body.reply?.trim() || !body.root_cause?.trim() || !body.fix_steps?.trim()) {
          return err(400, "VALIDATION_ERROR", "Reply, root cause, and fix steps are required.");
        }
        ticket.status = "HUMAN_RESOLVED";
        ticket.answer = body.reply;
        ticket.resolved_by = req.user.name;
        ticket.resolution_source = "HUMAN";
        ticket.resolved_at = new Date().toISOString();
        ticket.claimed_by = null;
        return { status: 200, body: ticket };
      }
    }
  }

  // Services
  if (path === "/v1/dashboard/services") {
    const list = mockStore.services[tenantId] ?? [];
    if (method === "GET") return { status: 200, body: { items: list } };
    if (method === "POST") {
      if (role !== "ADMIN") return err(403, "FORBIDDEN", "Only admins can manage services.");
      const body = (req.body ?? {}) as Omit<ServiceItem, "id">;
      if (!body.name?.trim()) return err(400, "VALIDATION_ERROR", "Service name is required.");
      const created: ServiceItem = {
        ...body,
        id: `svc_${Math.random().toString(36).slice(2, 8)}`,
      };
      list.push(created);
      mockStore.services[tenantId] = list;
      return { status: 201, body: created };
    }
  }

  // Documents & FAQ import (ADMIN only for mutations; ADMIN only for KB view)
  if (path.startsWith("/v1/documents") || path === "/v1/faq/import") {
    if (role !== "ADMIN") {
      return err(403, "FORBIDDEN", "Only agency admins can manage the knowledge base.");
    }
    const docs = mockStore.documents[tenantId] ?? [];
    if (path === "/v1/documents" && method === "GET") {
      const statusFilter = req.searchParams.get("status");
      const serviceFilter = req.searchParams.get("service");
      const q = (req.searchParams.get("q") ?? "").trim().toLowerCase();
      const filtered = docs.filter((d) => {
        if (statusFilter && d.status !== statusFilter) return false;
        if (serviceFilter && d.service_id !== serviceFilter) return false;
        if (q && !d.title.toLowerCase().includes(q)) return false;
        return true;
      });
      return { status: 200, body: { items: filtered } };
    }

    if (path === "/v1/documents" && method === "POST") {
      const body = (req.body ?? {}) as {
        title?: string;
        service_id?: string;
        doc_type?: DocumentItem["doc_type"];
        valid_until?: string | null;
        simulate_failure?: boolean;
      };
      if (!body.title?.trim() || !body.service_id) {
        return err(400, "VALIDATION_ERROR", "Title and service are required.");
      }
      const svc = (mockStore.services[tenantId] ?? []).find((s) => s.id === body.service_id);
      const doc: DocumentItem = {
        id: `doc_${Math.random().toString(36).slice(2, 8)}`,
        title: body.title.trim(),
        service_id: body.service_id,
        service_name: svc?.name ?? "General",
        doc_type: body.doc_type ?? "POLICY",
        language: "en",
        version: 1,
        status: body.simulate_failure ? "FAILED" : "UPLOADED",
        valid_until: body.valid_until ?? null,
        chunk_count: body.simulate_failure ? 0 : 18,
        last_indexed_at: body.simulate_failure ? null : new Date().toISOString(),
        failure_reason: body.simulate_failure
          ? "Scanned PDF contains no extractable text (NEEDS_OCR)."
          : undefined,
        failure_hint: body.simulate_failure
          ? "Export a text-based PDF or upload a Markdown/DOCX file."
          : undefined,
      };
      docs.unshift(doc);
      mockStore.documents[tenantId] = docs;
      return { status: 202, body: doc };
    }

    if (path === "/v1/faq/import" && method === "POST") {
      const body = (req.body ?? {}) as { csv_text?: string; service_id?: string };
      if (!body.csv_text?.includes("question,answer")) {
        return err(400, "VALIDATION_ERROR", "CSV must include question,answer header columns.");
      }
      const rows = body.csv_text.trim().split("\n").length - 1;
      const svc = (mockStore.services[tenantId] ?? []).find((s) => s.id === body.service_id);
      const doc: DocumentItem = {
        id: `doc_faq_${Math.random().toString(36).slice(2, 7)}`,
        title: `Imported FAQ (${rows} pairs)`,
        service_id: body.service_id ?? "svc_mw_bill",
        service_name: svc?.name ?? "General",
        doc_type: "FAQ",
        language: "en",
        version: 1,
        status: "INDEXED",
        valid_until: null,
        chunk_count: Math.max(1, rows),
        last_indexed_at: new Date().toISOString(),
      };
      docs.unshift(doc);
      return { status: 202, body: { imported_count: rows, document_id: doc.id } };
    }

    const docActionMatch = path.match(/^\/v1\/documents\/([^/]+)\/(extend|reindex)$/);
    if (docActionMatch && method === "POST") {
      const [, id, action] = docActionMatch;
      const doc = docs.find((d) => d.id === id);
      if (!doc) return err(404, "NOT_FOUND", "Document not found.");
      if (action === "extend") {
        const body = (req.body ?? {}) as { valid_until?: string; reason?: string };
        if (!body.valid_until || !body.reason?.trim()) {
          return err(400, "VALIDATION_ERROR", "New expiry date and written reason are required.");
        }
        doc.valid_until = body.valid_until;
        doc.status = "INDEXED";
        return { status: 200, body: doc };
      }
      if (action === "reindex") {
        doc.status = doc.failure_reason ? "FAILED" : "INDEXED";
        doc.last_indexed_at = new Date().toISOString();
        return { status: 202, body: doc };
      }
    }

    const docIdMatch = path.match(/^\/v1\/documents\/([^/]+)$/);
    if (docIdMatch) {
      const id = docIdMatch[1];
      const idx = docs.findIndex((d) => d.id === id);
      if (idx === -1) return err(404, "NOT_FOUND", "Document not found.");
      if (method === "PUT") {
        const body = (req.body ?? {}) as { valid_until?: string | null; title?: string };
        docs[idx].version += 1;
        docs[idx].status = "INDEXED";
        docs[idx].failure_reason = undefined;
        docs[idx].failure_hint = undefined;
        docs[idx].valid_until = body.valid_until ?? docs[idx].valid_until;
        if (body.title) docs[idx].title = body.title;
        docs[idx].last_indexed_at = new Date().toISOString();
        return { status: 202, body: docs[idx] };
      }
      if (method === "DELETE") {
        docs.splice(idx, 1);
        return { status: 204 };
      }
    }
  }

  // Coverage gaps (ADMIN, RESOLVER, VIEWER)
  if (path === "/v1/dashboard/coverage" && method === "GET") {
    return { status: 200, body: { items: mockStore.coverageGaps[tenantId] ?? [] } };
  }

  // Runbooks (VIEWER forbidden; RESOLVER read-only; ADMIN approve/edit/reject)
  if (path.startsWith("/v1/dashboard/runbooks")) {
    if (role === "VIEWER") {
      return err(403, "FORBIDDEN", "Viewers cannot access runbooks.");
    }
    const list = mockStore.runbooks[tenantId] ?? [];
    if (path === "/v1/dashboard/runbooks" && method === "GET") {
      return { status: 200, body: { items: list } };
    }
    const rbMatch = path.match(/^\/v1\/dashboard\/runbooks\/([^/]+)$/);
    if (rbMatch && method === "PATCH") {
      if (role !== "ADMIN") {
        return err(403, "FORBIDDEN", "Only agency admins can approve or edit runbooks.");
      }
      const rb = list.find((r) => r.id === rbMatch[1]);
      if (!rb) return err(404, "NOT_FOUND", "Runbook not found.");
      const body = (req.body ?? {}) as {
        action?: "APPROVE" | "REJECT" | "EDIT";
        steps?: string[];
        do_not?: string[];
      };
      if (body.action === "APPROVE") rb.status = "APPROVED";
      if (body.action === "REJECT") rb.status = "REJECTED";
      if (body.steps) rb.steps = body.steps;
      if (body.do_not) rb.do_not = body.do_not;
      return { status: 200, body: rb };
    }
  }

  // Settings (ADMIN only)
  if (
    path.startsWith("/v1/dashboard/settings") ||
    path === "/v1/config" ||
    path.startsWith("/v1/dashboard/staff") ||
    path.startsWith("/v1/dashboard/keys") ||
    path.startsWith("/v1/dashboard/webhooks") ||
    path === "/v1/dashboard/tenant-delete"
  ) {
    if (role !== "ADMIN") {
      return err(403, "FORBIDDEN", "Only agency admins can access settings.");
    }
    const tenantSettings = mockStore.settings[tenantId];
    if (!tenantSettings) return err(404, "NOT_FOUND", "Tenant settings not found.");

    if (path === "/v1/dashboard/settings" && method === "GET") {
      return { status: 200, body: tenantSettings };
    }
    if (path === "/v1/config" && method === "PUT") {
      tenantSettings.config = req.body as TenantSettings;
      return { status: 200, body: tenantSettings.config };
    }
    if (path === "/v1/dashboard/staff" && method === "POST") {
      const body = (req.body ?? {}) as {
        name?: string;
        email?: string;
        role?: StaffMember["role"];
      };
      if (!body.name || !body.email || !body.role) {
        return err(400, "VALIDATION_ERROR", "Name, email, and role are required.");
      }
      const member: StaffMember = {
        id: `usr_${Math.random().toString(36).slice(2, 8)}`,
        name: body.name,
        email: body.email,
        role: body.role,
        active: true,
        last_login_at: null,
      };
      tenantSettings.staff.push(member);
      return { status: 201, body: member };
    }
    if (path === "/v1/dashboard/keys" && method === "POST") {
      const body = (req.body ?? {}) as { name?: string; scopes?: string[] };
      if (!body.name?.trim()) return err(400, "VALIDATION_ERROR", "Key name is required.");
      const prefix = `tf_live_${Math.random().toString(36).slice(2, 10)}`;
      const fullKey = `${prefix}_${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
      const keySummary: ApiKeySummary = {
        id: `key_${Math.random().toString(36).slice(2, 8)}`,
        name: body.name.trim(),
        prefix,
        scopes: body.scopes?.length ? body.scopes : ["tickets:write", "tickets:read"],
        created_at: new Date().toISOString(),
        last_used_at: null,
        grace_until: null,
        revoked_at: null,
      };
      tenantSettings.keys.unshift(keySummary);
      return { status: 201, body: { key: keySummary, full_key: fullKey } };
    }
    const keyMatch = path.match(/^\/v1\/dashboard\/keys\/([^/]+)\/(rotate|revoke)$/);
    if (keyMatch && method === "POST") {
      const [, id, action] = keyMatch;
      const existing = tenantSettings.keys.find((k) => k.id === id);
      if (!existing) return err(404, "NOT_FOUND", "API key not found.");
      if (action === "revoke") {
        existing.revoked_at = new Date().toISOString();
        return { status: 200, body: existing };
      }
      const body = (req.body ?? {}) as { grace_hours?: number };
      const graceHours = body.grace_hours ?? 24;
      existing.grace_until = new Date(Date.now() + graceHours * 3600000).toISOString();
      const prefix = `tf_live_${Math.random().toString(36).slice(2, 10)}`;
      const fullKey = `${prefix}_${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
      const rotated: ApiKeySummary = {
        id: `key_${Math.random().toString(36).slice(2, 8)}`,
        name: `${existing.name} (rotated)`,
        prefix,
        scopes: existing.scopes,
        created_at: new Date().toISOString(),
        last_used_at: null,
        grace_until: null,
        revoked_at: null,
      };
      tenantSettings.keys.unshift(rotated);
      return { status: 201, body: { key: rotated, full_key: fullKey } };
    }
    if (path === "/v1/dashboard/webhooks" && method === "POST") {
      const body = (req.body ?? {}) as { url?: string; events?: string[] };
      if (!body.url?.startsWith("https://")) {
        return err(400, "VALIDATION_ERROR", "Webhook URL must start with https://");
      }
      const endpoint = {
        id: `wh_${Math.random().toString(36).slice(2, 8)}`,
        url: body.url,
        events: body.events?.length ? body.events : ["ticket.resolved"],
        active: true,
        last_status: null,
        last_delivery_at: null,
      };
      tenantSettings.webhooks.unshift(endpoint);
      const signingSecret = `whsec_${Math.random().toString(36).slice(2, 18)}`;
      return { status: 201, body: { webhook: endpoint, signing_secret: signingSecret } };
    }
    const whTestMatch = path.match(/^\/v1\/dashboard\/webhooks\/([^/]+)\/test$/);
    if (whTestMatch && method === "POST") {
      const delivery = {
        id: `del_${Math.random().toString(36).slice(2, 8)}`,
        endpoint_id: whTestMatch[1],
        event: "ticket.resolved",
        status: "DELIVERED" as const,
        attempts: 1,
        status_code: 200,
        created_at: new Date().toISOString(),
      };
      tenantSettings.deliveries.unshift(delivery);
      return { status: 200, body: delivery };
    }
    if (path === "/v1/dashboard/tenant-delete" && method === "POST") {
      const body = (req.body ?? {}) as { confirmation?: string };
      if (body.confirmation !== tenantSettings.config.display_name) {
        return err(400, "CONFIRMATION_MISMATCH", "Typed agency name does not match.");
      }
      return {
        status: 202,
        body: {
          scheduled_deletion_at: new Date(Date.now() + 24 * 3600000).toISOString(),
          receipt_id: `delrec_${Math.random().toString(36).slice(2, 10)}`,
        },
      };
    }
  }

  // Test console (ADMIN, RESOLVER)
  if (path === "/v1/dashboard/test-console" && method === "POST") {
    if (role === "VIEWER") {
      return err(403, "FORBIDDEN", "Viewers cannot run test queries.");
    }
    const body = (req.body ?? {}) as { subject?: string; body?: string };
    const qText = `${body.subject ?? ""} ${body.body ?? ""}`.toLowerCase();
    const isOutOfScope = qText.includes("sewer") || qText.includes("tax");
    const isHard = qText.includes("meter") && qText.includes("doubled");
    if (isOutOfScope) {
      return {
        status: 200,
        body: {
          ticket_id: `tkt_test_${Math.random().toString(36).slice(2, 6)}`,
          tier: "HARD",
          status: "IN_HUMAN_QUEUE",
          answer:
            "This request falls outside the agency's configured scope statement and has been routed to your human queue.",
          citations: [],
        },
      };
    }
    if (isHard) {
      return {
        status: 200,
        body: {
          ticket_id: `tkt_test_${Math.random().toString(36).slice(2, 6)}`,
          tier: "HARD",
          status: "IN_HUMAN_QUEUE",
          answer: null,
          citations: [],
        },
      };
    }
    return {
      status: 200,
      body: {
        ticket_id: `tkt_test_${Math.random().toString(36).slice(2, 6)}`,
        tier: "LOW",
        status: "AUTO_RESOLVED",
        answer:
          "Customers in good standing may receive one late-fee waiver within any rolling 12-month period.",
        citations: [
          { title: "Municipal Billing & Late-Fee Policy 2026", section: "Section 4.2" },
        ],
      },
    };
  }

  return err(404, "NOT_FOUND", "Endpoint not found.");
}
