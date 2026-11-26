export type UserRole = "ADMIN" | "RESOLVER" | "VIEWER" | "OPERATOR";

export type Tier = "LOW" | "MODERATE" | "HARD";

export type TicketStatus =
  | "AUTOMATION_RUNNING"
  | "WAITING_CLIENT"
  | "IN_HUMAN_QUEUE"
  | "CLAIMED"
  | "AUTO_RESOLVED"
  | "HUMAN_RESOLVED"
  | "UNRESOLVED";

export type Sentiment = "POSITIVE" | "NEUTRAL" | "FRUSTRATED" | "ANGRY";

export type DocumentStatus =
  | "UPLOADED"
  | "SCANNING"
  | "PARSING"
  | "CHUNKING"
  | "EMBEDDING"
  | "INDEXED"
  | "FAILED"
  | "EXPIRED";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  tenant_id: string | null;
  tenant_name: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    request_id: string;
  };
}

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  eligibility: string;
  links: string[];
  in_scope: boolean;
  escalation_contact?: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  service_id: string;
  service_name: string;
  doc_type: "POLICY" | "FAQ" | "GUIDE" | "PROCEDURE";
  language: string;
  version: number;
  status: DocumentStatus;
  valid_until: string | null;
  chunk_count: number;
  last_indexed_at: string | null;
  failure_reason?: string;
  failure_hint?: string;
}

export interface ClaimItem {
  id: string;
  text: string;
  status: "VERIFIED" | "UNVERIFIED";
  source_title: string;
  source_quote: string;
}

export interface TraceStep {
  step: number;
  stage: string;
  summary: string;
  duration_ms: number;
}

export interface TicketItem {
  id: string;
  external_id: string;
  customer_ref: string;
  subject: string;
  body: string;
  channel: "web" | "email" | "chat" | "api";
  service_id: string;
  service_name: string;
  tier: Tier;
  status: TicketStatus;
  sentiment: Sentiment;
  created_at: string;
  resolved_at: string | null;
  sla_deadline: string;
  claimed_by: string | null;
  claimed_at: string | null;
  triage_rationale: string;
  escalation_reason?: string;
  answer: string | null;
  draft_remediation?: string;
  resolved_by?: string | null;
  resolution_source?: "RAG" | "AGENT" | "HUMAN" | null;
  feedback?: { helpful: boolean; comment?: string } | null;
  claims: ClaimItem[];
  trace: TraceStep[];
  citations: { title: string; section: string; valid_until: string | null }[];
}

export interface OverviewStats {
  raised: number;
  raised_by_tier: { low: number; moderate: number; hard: number };
  auto_resolved: number;
  human_resolved: number;
  open: number;
  open_by_status: {
    automation_running: number;
    waiting_client: number;
    in_human_queue: number;
    claimed: number;
  };
  escalated: number;
  unresolved: number;
  deflection_rate: number;
  reopen_rate: number;
  sla_compliance_rate: number;
  sla_breaches: number;
  cost_per_ticket_usd: number;
  median_resolution_seconds: {
    low: number;
    moderate: number;
    hard: number;
  };
  series_by_day: {
    date: string;
    low: number;
    moderate: number;
    hard: number;
  }[];
  sentiment_counts: {
    positive: number;
    neutral: number;
    frustrated: number;
    angry: number;
  };
}

export interface CoverageGapItem {
  id: string;
  service_id: string;
  service_name: string;
  topic: string;
  count: number;
  example_queries: string[];
  last_seen_at: string;
}

export interface RunbookDraft {
  id: string;
  title: string;
  service_name: string;
  status: "DRAFT" | "APPROVED" | "REJECTED";
  source_ticket_ids: string[];
  steps: string[];
  do_not: string[];
  failed_hypotheses: string[];
  usage_count: number;
  tier_drop_count: number;
  created_at: string;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  grace_until: string | null;
  revoked_at: string | null;
}

export interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  last_status: number | null;
  last_delivery_at: string | null;
}

export interface WebhookDelivery {
  id: string;
  endpoint_id: string;
  event: string;
  status: "DELIVERED" | "RETRYING" | "FAILED";
  attempts: number;
  status_code: number | null;
  created_at: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "RESOLVER" | "VIEWER";
  active: boolean;
  last_login_at: string | null;
}

export interface TenantSettings {
  display_name: string;
  tone: "formal" | "friendly" | "concise";
  scope_statement: string;
  languages: string[];
  sla_hours: { low: number; moderate: number; hard: number };
  escalation_emails: string[];
  quiet_hours: string;
  retention_days: number;
}

export interface PlatformStatusResponse {
  overall: "OPERATIONAL" | "DEGRADED";
  components: {
    name: string;
    state: "OPERATIONAL" | "DEGRADED";
    updated_at: string;
  }[];
  incidents: {
    id: string;
    title: string;
    state: "RESOLVED" | "MONITORING";
    started_at: string;
    summary: string;
  }[];
}

export interface OperatorTenantSummary {
  id: string;
  name: string;
  status: "ACTIVE" | "PENDING_APPROVAL" | "SUSPENDED";
  docs_used: number;
  docs_limit: number;
  tickets_month: number;
  tickets_limit: number;
  ingestion_backlog: number;
  webhook_failure_rate: number;
}
