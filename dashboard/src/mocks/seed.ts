import type {
  ApiKeySummary,
  CoverageGapItem,
  DocumentItem,
  OperatorTenantSummary,
  PlatformStatusResponse,
  RunbookDraft,
  ServiceItem,
  StaffMember,
  TenantSettings,
  TicketItem,
  UserProfile,
  WebhookDelivery,
  WebhookEndpoint,
} from "@/lib/api/types";

export interface SeedUser extends UserProfile {
  password: string;
}

export const SEED_USERS: SeedUser[] = [
  {
    id: "usr_mw_admin",
    email: "admin@metrowater.example",
    password: "Password123!",
    name: "Priya Nair",
    role: "ADMIN",
    tenant_id: "ten_metrowater",
    tenant_name: "MetroWater Board",
  },
  {
    id: "usr_mw_resolver",
    email: "resolver@metrowater.example",
    password: "Password123!",
    name: "David Chen",
    role: "RESOLVER",
    tenant_id: "ten_metrowater",
    tenant_name: "MetroWater Board",
  },
  {
    id: "usr_mw_viewer",
    email: "viewer@metrowater.example",
    password: "Password123!",
    name: "Hannah Brooks",
    role: "VIEWER",
    tenant_id: "ten_metrowater",
    tenant_name: "MetroWater Board",
  },
  {
    id: "usr_sn_admin",
    email: "admin@swiftnet.example",
    password: "Password123!",
    name: "Marcus Alvarez",
    role: "ADMIN",
    tenant_id: "ten_swiftnet",
    tenant_name: "SwiftNet Telecom",
  },
  {
    id: "usr_cb_admin",
    email: "admin@citybank.example",
    password: "Password123!",
    name: "Rachel Okafor",
    role: "ADMIN",
    tenant_id: "ten_citybank",
    tenant_name: "CityBank Services",
  },
  {
    id: "usr_operator",
    email: "operator@triage-flywheel.example",
    password: "OperatorPassword123!",
    name: "Platform Operator",
    role: "OPERATOR",
    tenant_id: null,
    tenant_name: null,
  },
];

const NOW = new Date("2026-11-26T12:00:00Z").getTime();
const DAY_MS = 86400000;

function isoOffset(daysOffset: number, hoursOffset = 0): string {
  return new Date(NOW + daysOffset * DAY_MS + hoursOffset * 3600000).toISOString();
}

export const SEED_SERVICES: Record<string, ServiceItem[]> = {
  ten_metrowater: [
    {
      id: "svc_mw_conn",
      name: "New connection",
      description: "Residential and commercial water meter installations.",
      eligibility: "Property owners and authorized tenants within district boundaries.",
      links: ["https://metrowater.example/new-connection"],
      in_scope: true,
      escalation_contact: "connections@metrowater.example",
    },
    {
      id: "svc_mw_bill",
      name: "Billing dispute",
      description: "Meter reading reviews, late-fee waivers, and payment plans.",
      eligibility: "Active municipal water accounts.",
      links: ["https://metrowater.example/billing"],
      in_scope: true,
      escalation_contact: "billing-review@metrowater.example",
    },
    {
      id: "svc_mw_leak",
      name: "Leak report",
      description: "Main line breaks, hydrant leaks, and emergency shutoffs.",
      eligibility: "Public reporting across all service zones.",
      links: ["https://metrowater.example/leaks"],
      in_scope: true,
      escalation_contact: "dispatch@metrowater.example",
    },
  ],
  ten_swiftnet: [
    {
      id: "svc_sn_bb",
      name: "Broadband",
      description: "Fiber and cable home internet plans and router setup.",
      eligibility: "Residential subscribers.",
      links: [],
      in_scope: true,
    },
    {
      id: "svc_sn_mob",
      name: "Mobile plans",
      description: "SIM activation, roaming, and number porting.",
      eligibility: "Mobile account holders.",
      links: [],
      in_scope: true,
    },
    {
      id: "svc_sn_out",
      name: "Outages",
      description: "Regional service status and maintenance windows.",
      eligibility: "All subscribers.",
      links: [],
      in_scope: true,
    },
  ],
  ten_citybank: [
    {
      id: "svc_cb_cards",
      name: "Cards",
      description: "Debit and credit card limits, replacements, and travel notices.",
      eligibility: "Verified retail banking customers.",
      links: [],
      in_scope: true,
    },
    {
      id: "svc_cb_transfers",
      name: "Transfers",
      description: "Domestic ACH and wire settlement timelines.",
      eligibility: "Checking and savings accounts.",
      links: [],
      in_scope: true,
    },
    {
      id: "svc_cb_kyc",
      name: "KYC",
      description: "Identity verification document requirements.",
      eligibility: "New and existing customers.",
      links: [],
      in_scope: true,
    },
  ],
};

export const SEED_DOCUMENTS: Record<string, DocumentItem[]> = {
  ten_metrowater: [
    {
      id: "doc_mw_1",
      title: "Municipal Billing & Late-Fee Policy 2026",
      service_id: "svc_mw_bill",
      service_name: "Billing dispute",
      doc_type: "POLICY",
      language: "en",
      version: 3,
      status: "INDEXED",
      valid_until: isoOffset(180),
      chunk_count: 42,
      last_indexed_at: isoOffset(-5),
    },
    {
      id: "doc_mw_2",
      title: "New Water Connection Eligibility Guide",
      service_id: "svc_mw_conn",
      service_name: "New connection",
      doc_type: "GUIDE",
      language: "en",
      version: 2,
      status: "INDEXED",
      valid_until: isoOffset(5), // expiring within 7 days
      chunk_count: 28,
      last_indexed_at: isoOffset(-14),
    },
    {
      id: "doc_mw_3",
      title: "Emergency Leak Dispatch Protocol",
      service_id: "svc_mw_leak",
      service_name: "Leak report",
      doc_type: "PROCEDURE",
      language: "en",
      version: 1,
      status: "INDEXED",
      valid_until: isoOffset(22), // expiring within 30 days
      chunk_count: 19,
      last_indexed_at: isoOffset(-20),
    },
    {
      id: "doc_mw_4",
      title: "Winter Shutoff Moratorium Rules 2025",
      service_id: "svc_mw_bill",
      service_name: "Billing dispute",
      doc_type: "POLICY",
      language: "en",
      version: 1,
      status: "EXPIRED",
      valid_until: isoOffset(-3), // expired
      chunk_count: 16,
      last_indexed_at: isoOffset(-90),
    },
    {
      id: "doc_mw_5",
      title: "Commercial Backflow Inspection Scan",
      service_id: "svc_mw_conn",
      service_name: "New connection",
      doc_type: "GUIDE",
      language: "en",
      version: 1,
      status: "FAILED",
      valid_until: null,
      chunk_count: 0,
      last_indexed_at: null,
      failure_reason: "Scanned PDF contains no extractable text (NEEDS_OCR).",
      failure_hint: "Export a text-based PDF or upload a Markdown/DOCX version.",
    },
    {
      id: "doc_mw_6",
      title: "Payment Plan Installment FAQ",
      service_id: "svc_mw_bill",
      service_name: "Billing dispute",
      doc_type: "FAQ",
      language: "en",
      version: 1,
      status: "INDEXED",
      valid_until: isoOffset(90),
      chunk_count: 24,
      last_indexed_at: isoOffset(-2),
    },
  ],
  ten_swiftnet: [
    {
      id: "doc_sn_1",
      title: "Fiber Installation & ONT Activation Guide",
      service_id: "svc_sn_bb",
      service_name: "Broadband",
      doc_type: "GUIDE",
      language: "en",
      version: 2,
      status: "INDEXED",
      valid_until: isoOffset(120),
      chunk_count: 35,
      last_indexed_at: isoOffset(-4),
    },
    {
      id: "doc_sn_2",
      title: "International Roaming Schedule",
      service_id: "svc_sn_mob",
      service_name: "Mobile plans",
      doc_type: "POLICY",
      language: "en",
      version: 1,
      status: "INDEXED",
      valid_until: isoOffset(4),
      chunk_count: 21,
      last_indexed_at: isoOffset(-30),
    },
  ],
  ten_citybank: [
    {
      id: "doc_cb_1",
      title: "Retail Card Replacement & Freeze Policy",
      service_id: "svc_cb_cards",
      service_name: "Cards",
      doc_type: "POLICY",
      language: "en",
      version: 4,
      status: "INDEXED",
      valid_until: isoOffset(200),
      chunk_count: 48,
      last_indexed_at: isoOffset(-1),
    },
  ],
};

function generateTicketsForTenant(
  tenantId: string,
  services: ServiceItem[],
  count: number
): TicketItem[] {
  const subjectsByService: Record<string, string[]> = {
    svc_mw_bill: [
      "Late fee waiver eligibility on municipal bill",
      "Estimated water bill looks higher than normal",
      "Setting up a 6-month installment payment plan",
      "Meter replaced last week and bill doubled",
    ],
    svc_mw_conn: [
      "Permit requirements for new residential water meter",
      "Timeline for commercial backflow inspection",
      "Transferring water service to a new property owner",
    ],
    svc_mw_leak: [
      "Standing water near curb stop valve",
      "Reporting a main line leak on Elm Avenue",
      "Low water pressure after street hydrant flushing",
    ],
    svc_sn_bb: [
      "ONT optical light blinking red after storm",
      "Upgrading fiber tier from 300 Mbps to 1 Gbps",
    ],
    svc_sn_mob: [
      "Number port stuck in pending status",
      "Roaming data cap in Canada",
    ],
    svc_sn_out: ["Checking outage status in North District"],
    svc_cb_cards: [
      "Travel notice for debit card usage abroad",
      "Replacing a damaged chip card",
    ],
    svc_cb_transfers: ["Domestic wire cutoff time for same-day credit"],
    svc_cb_kyc: ["Accepted proof-of-address documents for KYC"],
  };

  const sentiments: TicketItem["sentiment"][] = [
    "NEUTRAL",
    "POSITIVE",
    "FRUSTRATED",
    "ANGRY",
  ];

  const list: TicketItem[] = [];
  for (let i = 0; i < count; i++) {
    const svc = services[i % services.length];
    const pool = subjectsByService[svc.id] ?? ["General service inquiry"];
    const subject = pool[i % pool.length];
    const dayAgo = i % 30;
    const mod = i % 10;
    const tier: TicketItem["tier"] =
      i < 6 ? "HARD" : mod < 5 ? "LOW" : mod < 8 ? "MODERATE" : "HARD";
    let status: TicketItem["status"];
    if (i < 6) {
      status = i % 2 === 0 ? "IN_HUMAN_QUEUE" : "CLAIMED";
    } else if (i === 6) {
      status = "WAITING_CLIENT";
    } else if (i === 7) {
      status = "AUTOMATION_RUNNING";
    } else if (tier === "HARD") {
      status = i % 7 === 0 ? "UNRESOLVED" : "HUMAN_RESOLVED";
    } else {
      status = "AUTO_RESOLVED";
    }

    const createdAt = isoOffset(-dayAgo, -(i % 12));
    const resolvedAt =
      status === "AUTO_RESOLVED" ||
      status === "HUMAN_RESOLVED" ||
      status === "UNRESOLVED"
        ? isoOffset(-dayAgo, -(i % 12) + (tier === "LOW" ? 0.02 : tier === "MODERATE" ? 0.1 : 1.5))
        : null;

    const slaDeadline =
      i < 2
        ? isoOffset(0, 1 + i) // urgent SLA soon
        : isoOffset(-dayAgo, 4);

    list.push({
      id: `tkt_${tenantId.slice(4, 6)}_${String(1000 + i)}`,
      external_id: `ext_${2000 + i}`,
      customer_ref: `cust_${(i * 17) % 900 + 100}`,
      subject,
      body: `Customer inquiry regarding ${svc.name.toLowerCase()}: ${subject}. Account reference verified at channel intake.`,
      channel: (["web", "email", "chat", "api"] as const)[i % 4],
      service_id: svc.id,
      service_name: svc.name,
      tier,
      status,
      sentiment: sentiments[i % sentiments.length],
      created_at: createdAt,
      resolved_at: resolvedAt,
      sla_deadline: slaDeadline,
      claimed_by: status === "CLAIMED" ? "David Chen" : null,
      claimed_at: status === "CLAIMED" ? isoOffset(0, -0.2) : null,
      triage_rationale:
        tier === "LOW"
          ? `Matched ${svc.name} policy chunks with high lexical and semantic confidence.`
          : tier === "MODERATE"
            ? `Ambiguous account context; routed to guided follow-up and document verification.`
            : `No active policy covers this edge case or customer requested human review.`,
      escalation_reason:
        tier === "HARD"
          ? "Insufficient verified policy evidence for automated reply."
          : undefined,
      answer:
        status === "AUTO_RESOLVED" || status === "HUMAN_RESOLVED"
          ? `Based on ${svc.name} policy, your request has been reviewed. One late-fee waiver or standard adjustment is permitted per 12-month billing cycle when the account is in good standing.`
          : null,
      draft_remediation:
        status === "IN_HUMAN_QUEUE" || status === "CLAIMED"
          ? `Verify the recent meter replacement work order in the billing ledger, compare the previous 90-day daily average, and issue an adjustment if the read reflects a miscalibrated multiplier.`
          : undefined,
      resolved_by:
        status === "HUMAN_RESOLVED"
          ? "David Chen"
          : status === "AUTO_RESOLVED"
            ? "Engine"
            : null,
      resolution_source:
        status === "HUMAN_RESOLVED"
          ? "HUMAN"
          : status === "AUTO_RESOLVED"
            ? tier === "LOW"
              ? "RAG"
              : "AGENT"
            : null,
      feedback:
        status === "AUTO_RESOLVED" && i % 5 === 0
          ? { helpful: i % 15 !== 0, comment: i % 15 === 0 ? "Needed exact form link" : undefined }
          : null,
      claims: [
        {
          id: `clm_${i}_1`,
          text: "One courtesy fee waiver is permitted per 12-month billing cycle.",
          status: tier === "HARD" ? "UNVERIFIED" : "VERIFIED",
          source_title: "Municipal Billing & Late-Fee Policy 2026",
          source_quote:
            "Section 4.2: Customers in good standing may receive one late-fee waiver within any rolling 12-month period.",
        },
      ],
      trace: [
        { step: 1, stage: "Triage", summary: `Classified as ${tier} for ${svc.name}`, duration_ms: 140 },
        { step: 2, stage: "Retrieval", summary: "Retrieved 4 active chunks (expired excluded)", duration_ms: 210 },
        {
          step: 3,
          stage: "Claim check",
          summary: tier === "HARD" ? "Unverified claim -> escalated" : "All claims verified against sources",
          duration_ms: 185,
        },
      ],
      citations:
        tier === "HARD"
          ? []
          : [
              {
                title: "Municipal Billing & Late-Fee Policy 2026",
                section: "Section 4.2",
                valid_until: isoOffset(180),
              },
            ],
    });
  }
  return list;
}

export const SEED_TICKETS: Record<string, TicketItem[]> = {
  ten_metrowater: generateTicketsForTenant("ten_metrowater", SEED_SERVICES.ten_metrowater, 132),
  ten_swiftnet: generateTicketsForTenant("ten_swiftnet", SEED_SERVICES.ten_swiftnet, 64),
  ten_citybank: generateTicketsForTenant("ten_citybank", SEED_SERVICES.ten_citybank, 52),
};

export const SEED_COVERAGE_GAPS: Record<string, CoverageGapItem[]> = {
  ten_metrowater: [
    {
      id: "gap_mw_1",
      service_id: "svc_mw_bill",
      service_name: "Billing dispute",
      topic: "Post-replacement smart meter billing spike",
      count: 14,
      example_queries: [
        "My meter was replaced Tuesday and my bill doubled",
        "How do I dispute an automated meter multiplier reading?",
      ],
      last_seen_at: isoOffset(0, -2),
    },
    {
      id: "gap_mw_2",
      service_id: "svc_mw_bill",
      service_name: "Billing dispute",
      topic: "Winter shutoff moratorium rules (policy expired)",
      count: 9,
      example_queries: [
        "Are winter shutoffs paused during December freeze warnings?",
      ],
      last_seen_at: isoOffset(-1),
    },
    {
      id: "gap_mw_3",
      service_id: "svc_mw_conn",
      service_name: "New connection",
      topic: "Commercial backflow testing exemptions",
      count: 6,
      example_queries: [
        "Do small retail storefronts need annual backflow certification?",
      ],
      last_seen_at: isoOffset(-2),
    },
  ],
  ten_swiftnet: [
    {
      id: "gap_sn_1",
      service_id: "svc_sn_mob",
      service_name: "Mobile plans",
      topic: "eSIM transfer across carrier-locked devices",
      count: 11,
      example_queries: ["Can I activate an eSIM while my phone is on installment?"],
      last_seen_at: isoOffset(-1),
    },
  ],
  ten_citybank: [],
};

export const SEED_RUNBOOKS: Record<string, RunbookDraft[]> = {
  ten_metrowater: [
    {
      id: "rb_mw_1",
      title: "Post-replacement meter spike verification",
      service_name: "Billing dispute",
      status: "DRAFT",
      source_ticket_ids: ["tkt_me_1003", "tkt_me_1015", "tkt_me_1027"],
      steps: [
        "Confirm whether a meter swap occurred within the past 45 days.",
        "Ask the customer for the serial number stamped on the new register.",
        "Escalate to billing-review if consumption exceeds 2.5x the 90-day baseline.",
      ],
      do_not: [
        "Do not issue an immediate credit before the work order serial is verified.",
        "Do not advise customers to open or tamper with the meter pit.",
      ],
      failed_hypotheses: [
        "Assuming seasonal irrigation caused the spike without checking meter swap logs.",
      ],
      usage_count: 0,
      tier_drop_count: 0,
      created_at: isoOffset(-2),
    },
    {
      id: "rb_mw_2",
      title: "Courtesy late-fee waiver eligibility check",
      service_name: "Billing dispute",
      status: "APPROVED",
      source_ticket_ids: ["tkt_me_1001", "tkt_me_1009"],
      steps: [
        "Verify account has zero prior waivers in the last 12 months.",
        "Cite Municipal Billing & Late-Fee Policy Section 4.2.",
      ],
      do_not: ["Do not waive fees on accounts currently in shutoff collections."],
      failed_hypotheses: ["Checking only the current calendar year instead of rolling 12 months."],
      usage_count: 27,
      tier_drop_count: 18,
      created_at: isoOffset(-19),
    },
  ],
  ten_swiftnet: [],
  ten_citybank: [],
};

export const SEED_SETTINGS: Record<
  string,
  {
    config: TenantSettings;
    staff: StaffMember[];
    keys: ApiKeySummary[];
    webhooks: WebhookEndpoint[];
    deliveries: WebhookDelivery[];
  }
> = {
  ten_metrowater: {
    config: {
      display_name: "MetroWater Board",
      tone: "formal",
      scope_statement:
        "Handles residential and commercial municipal water connections, billing inquiries, and public leak reports. Does not handle sewer lateral repairs on private property or state tax assessments.",
      languages: ["en"],
      sla_hours: { low: 4, moderate: 8, hard: 24 },
      escalation_emails: ["dispatch@metrowater.example", "billing-review@metrowater.example"],
      quiet_hours: "22:00–06:00 EST",
      retention_days: 180,
    },
    staff: [
      {
        id: "usr_mw_admin",
        name: "Priya Nair",
        email: "admin@metrowater.example",
        role: "ADMIN",
        active: true,
        last_login_at: isoOffset(0, -1),
      },
      {
        id: "usr_mw_resolver",
        name: "David Chen",
        email: "resolver@metrowater.example",
        role: "RESOLVER",
        active: true,
        last_login_at: isoOffset(-1),
      },
      {
        id: "usr_mw_viewer",
        name: "Hannah Brooks",
        email: "viewer@metrowater.example",
        role: "VIEWER",
        active: true,
        last_login_at: isoOffset(-3),
      },
    ],
    keys: [
      {
        id: "key_mw_1",
        name: "Production portal integration",
        prefix: "tf_live_mw84a19c",
        scopes: ["tickets:write", "tickets:read"],
        created_at: isoOffset(-45),
        last_used_at: isoOffset(0, -0.5),
        grace_until: null,
        revoked_at: null,
      },
      {
        id: "key_mw_2",
        name: "Document sync job",
        prefix: "tf_live_mw19d02f",
        scopes: ["docs:write"],
        created_at: isoOffset(-12),
        last_used_at: isoOffset(-2),
        grace_until: null,
        revoked_at: null,
      },
    ],
    webhooks: [
      {
        id: "wh_mw_1",
        url: "https://portal.metrowater.example/webhooks/triage",
        events: ["ticket.resolved", "ticket.escalated", "ticket.sla_warning"],
        active: true,
        last_status: 200,
        last_delivery_at: isoOffset(0, -1),
      },
    ],
    deliveries: [
      {
        id: "del_mw_1",
        endpoint_id: "wh_mw_1",
        event: "ticket.resolved",
        status: "DELIVERED",
        attempts: 1,
        status_code: 200,
        created_at: isoOffset(0, -1),
      },
      {
        id: "del_mw_2",
        endpoint_id: "wh_mw_1",
        event: "ticket.sla_warning",
        status: "RETRYING",
        attempts: 2,
        status_code: 503,
        created_at: isoOffset(-1),
      },
    ],
  },
  ten_swiftnet: {
    config: {
      display_name: "SwiftNet Telecom",
      tone: "concise",
      scope_statement:
        "Handles broadband, mobile plans, and regional outage inquiries.",
      languages: ["en"],
      sla_hours: { low: 2, moderate: 4, hard: 12 },
      escalation_emails: ["noc@swiftnet.example"],
      quiet_hours: "None (24/7)",
      retention_days: 180,
    },
    staff: [
      {
        id: "usr_sn_admin",
        name: "Marcus Alvarez",
        email: "admin@swiftnet.example",
        role: "ADMIN",
        active: true,
        last_login_at: isoOffset(-1),
      },
    ],
    keys: [
      {
        id: "key_sn_1",
        name: "Primary API key",
        prefix: "tf_live_sn72b44e",
        scopes: ["tickets:write", "tickets:read", "docs:write"],
        created_at: isoOffset(-20),
        last_used_at: isoOffset(0, -2),
        grace_until: null,
        revoked_at: null,
      },
    ],
    webhooks: [],
    deliveries: [],
  },
  ten_citybank: {
    config: {
      display_name: "CityBank Services",
      tone: "formal",
      scope_statement:
        "Handles retail card policies, transfer timelines, and KYC requirements.",
      languages: ["en"],
      sla_hours: { low: 2, moderate: 6, hard: 12 },
      escalation_emails: ["compliance@citybank.example"],
      quiet_hours: "21:00–07:00 EST",
      retention_days: 365,
    },
    staff: [
      {
        id: "usr_cb_admin",
        name: "Rachel Okafor",
        email: "admin@citybank.example",
        role: "ADMIN",
        active: true,
        last_login_at: isoOffset(-2),
      },
    ],
    keys: [],
    webhooks: [],
    deliveries: [],
  },
};

export const SEED_PLATFORM_STATUS: PlatformStatusResponse = {
  overall: "OPERATIONAL",
  components: [
    { name: "Public Ticket & Ingestion API", state: "OPERATIONAL", updated_at: isoOffset(0, -1) },
    { name: "Document Processing Worker", state: "OPERATIONAL", updated_at: isoOffset(0, -1) },
    { name: "Signed Webhook Delivery", state: "OPERATIONAL", updated_at: isoOffset(0, -1) },
  ],
  incidents: [
    {
      id: "inc_2026_11_12",
      title: "Elevated webhook retry latency in us-east",
      state: "RESOLVED",
      started_at: isoOffset(-14),
      summary:
        "Outbound webhook workers experienced 90-second queue delays for 18 minutes. All queued deliveries completed with exponential backoff.",
    },
  ],
};

export const SEED_OPERATOR_TENANTS: OperatorTenantSummary[] = [
  {
    id: "ten_metrowater",
    name: "MetroWater Board",
    status: "ACTIVE",
    docs_used: 6,
    docs_limit: 200,
    tickets_month: 132,
    tickets_limit: 5000,
    ingestion_backlog: 0,
    webhook_failure_rate: 0.01,
  },
  {
    id: "ten_swiftnet",
    name: "SwiftNet Telecom",
    status: "ACTIVE",
    docs_used: 2,
    docs_limit: 200,
    tickets_month: 64,
    tickets_limit: 5000,
    ingestion_backlog: 1,
    webhook_failure_rate: 0,
  },
  {
    id: "ten_citybank",
    name: "CityBank Services",
    status: "ACTIVE",
    docs_used: 1,
    docs_limit: 200,
    tickets_month: 52,
    tickets_limit: 5000,
    ingestion_backlog: 0,
    webhook_failure_rate: 0,
  },
];
