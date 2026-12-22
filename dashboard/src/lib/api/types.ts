export type UserRole = "ADMIN" | "RESOLVER" | "VIEWER" | "OPERATOR";

export type Tier = "LOW" | "MODERATE" | "HARD";

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  tenant_id: string;
  tenant_name: string;
}

export interface ApiErrorBody {
  error?: {
    code: string;
    message: string;
    request_id: string;
  };
  detail?: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  eligibility?: string;
  in_scope: boolean;
}

export interface DocumentItem {
  id: string;
  title: string;
  doc_type: string;
  current_version: number;
  status: string;
  valid_until: string | null;
}

export interface TicketItem {
  id: string;
  subject: string;
  body?: string;
  status: string;
  tier: string | null;
  resolution_source: string | null;
  answer?: string | null;
  created_at: string;
  sla_deadline?: string;
  reason?: string;
  packet?: Record<string, unknown>;
  draft_remediation?: string;
  claimed_by?: string | null;
}

export interface OverviewStats {
  raised: {
    total: number;
    by_tier: {
      LOW: number;
      MODERATE: number;
      HARD: number;
      UNASSIGNED: number;
    };
  };
  auto_resolved: number;
  human_resolved: number;
  open: {
    total: number;
    by_state: {
      AUTOMATION_RUNNING: number;
      WAITING_CLIENT: number;
      IN_HUMAN_QUEUE: number;
      CLAIMED: number;
    };
  };
  escalated: {
    total: number;
    by_reason: Record<string, number>;
  };
  deflection_rate: number;
  reopen_negative_feedback_rate: number;
  mttr_seconds: {
    overall: number;
    auto: number;
    human: number;
  };
  sla_compliance: {
    rate: number;
    breaches: number;
  };
  sentiment: {
    distribution: {
      NEGATIVE: number;
      NEUTRAL: number;
      POSITIVE: number;
    };
    mean_trajectory_delta: number;
  };
  cost_per_ticket_usd: number;
  total_cost_usd: number;
}

export interface CoverageGapItem {
  id: string;
  ticket_id: string;
  service_id: string | null;
  query: string;
  reason: string;
  created_at: string;
}

export interface RunbookDraft {
  id: string;
  title: string;
  status: string;
  steps: string[];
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
}

export interface WebhookDelivery {
  id: string;
  endpoint_id: string;
  event_id?: string;
  status: string;
  attempts: number;
  last_status_code: number | null;
  created_at: string;
}

export interface StaffMember {
  id: string;
  email: string;
  role: "ADMIN" | "RESOLVER" | "VIEWER";
  active: boolean;
  last_login_at: string | null;
}

export interface TenantSettings {
  scope_statement: string;
  tone: string;
  retention_days: number;
  quiet_hours?: string;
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
