# Build Progress (`triage-flywheel`)

## Phase Checklist
- [x] Phase 0: Foundation (`make up && make test`, `make lint`, and `make test-live` all green)
- [x] Phase 1: Data and Mock World (10 services, 14 scenarios, 48 docs, 156 tickets, 10 bad-quote cases; deterministic seed verified)
- [x] Phase 2: Triage Engine (90.0% routing accuracy, 100.0% sentiment accuracy on 30 stratified tickets; all override & VADER tests green)
- [x] Phase 3: Low-Tier RAG + Claim–Evidence Layer (100% Low-tier accuracy on 12 tickets, 0 uncited, 3/3 adversarial escalated, 10/10 bad quotes caught)
- [x] Phase 4: Moderate-Tier Agent Loop (90.0% root-cause accuracy on 10 scenarios; safety, bounds, plateau, stage-subset, dedup, & pause/resume tests green)
- [x] Phase 5: HITL Escalation (all 7 stop reasons pass validator; SLA queue & claim/resolve API green; live context_score=1.0, transfer=1.90s)
- [x] Phase 6: Learning Flywheel (E2E 3+ resolutions -> draft -> approve -> Low-tier RAG tier drop; HIGH_RISK stripping & zero-leakage tests green)
- [x] Phase T1: Tenancy and Auth (`tenants`, `users`, `sessions`, `api_keys`, `audit_log`, `tenant_id` + RLS, isolation & RBAC gates; 53 passed)
- [x] Phase T2: Knowledge Base and Ingestion (20-page PDF < 60s, checksum no-op, expiry enforcement P5, SSRF/scanner/poisoned-doc security; 61 passed)
- [x] Phase T3: Tenant HITL, Notifications, and Signed Webhooks (HMAC-SHA256 + replay rejection, retries/FAILED, claim/release/auto-release, SLA 80%/100%, quiet hours, /v1/tickets; 64 passed)
- [x] Phase T4: Agency Dashboard (Next.js) + Stats SQL Ground Truth (`backend/stats/`, CSV export, ground-truth P8 test; 65 passed)
- [x] Phase T5: Public Website + Onboarding Flow (`/`, `/signup`, `/login`, `/docs`, `/status`, `/dashboard`; `next build` green)
- [x] Phase T6: Hardening & Security (OWASP headers, per-tenant 429 rate limit, `DELETE /v1/tenant` deletion receipt; 67 passed)
- [x] Phase 7/8/9: Multi-Tenant Benchmark, Ablation, & Demo (`reports/benchmark.md`: 59.5% MTTR reduction, 2.1% false deflection; `make seed-tenants`; `README.md`)
- [x] Phase 7 (Core PRD Section 9): `/tickets`, `/tickets/{id}`, `/tickets/{id}/client-answer`, `/tickets/{id}/events` (SSE), `/metrics/summary`, `/metrics/flywheel`, `/admin/eval/run`, & interactive Next.js Dashboard (68 passed, `next build` green)

---

## Phase T6, Core P8, & Phase T7 Plan
1. Add security headers middleware (`X-Content-Type-Options`, `CSP frame-ancestors 'none'`, `X-Request-ID`), per-tenant rate limiter (`429 Retry-After`), and `DELETE /v1/tenant` (full data + object cleanup + deletion receipt) in `backend/app/api_public/tenant_ops.py` + `tests/security/test_t6_hardening.py`.
2. Implement `baseline/pipeline.py` (linear classifier -> RAG -> escalate) and `eval/run_benchmark.py` generating `reports/benchmark.md` + `reports/benchmark.json` (Baseline vs. Platform, `SEEN` vs. `UNSEEN`, cumulative ablation, composite + component scores, multi-tenant isolation check, honest limitations).
3. Implement `eval/seed_tenants.py` (MetroWater Board, SwiftNet Telecom, CityBank Services with canary strings), add `make seed-tenants` to `Makefile`, and write `README.md` with 5-minute quickstart & demo walkthrough.
4. Run `make eval`, `make seed-tenants`, `make test`, `make lint`, and commit.

---

## Phase T4 & T5 Plan: Stats, Agency Dashboard, and Public Website
1. Implement `backend/stats/queries.py` with docstrings matching Section 10.1 metric definitions (raised, auto/human resolved, open breakdown, deflection rate, reopen/negative-feedback rate, MTTR, SLA compliance, sentiment, cost per ticket) + `GET /v1/stats/overview`, `GET /v1/stats/coverage-gaps`, `GET /v1/tickets`, `GET /v1/tickets/export.csv`.
2. Write `tests/stats/test_t4_stats.py` asserting 100% ground-truth match (Goal P8) and cross-tenant isolation.
3. Scaffold Next.js App Router (`dashboard/`) combining Public Website (`/`, `/signup`, `/login`, `/docs`, `/status`) and Agency Dashboard (`/dashboard` with Overview, Tickets, HITL Queue, Knowledge Base, Runbooks, Settings, Test Console).
4. Run `npm install && npm run build` in `dashboard/`, plus `make test && make lint`, and commit.

---

## Phase T3 Plan: Tenant HITL, Notifications, and Signed Webhooks
1. Add `TenantConfig`, `WebhookEndpoint`, `WebhookDelivery`, `Notification`, `TicketFeedback`, and `UsageCounter` tables + migration `0009_webhooks_tickets_tables.py`.
2. Implement `backend/notifications/`: HMAC-SHA256 webhook signing/verification (`t=<unix>,v1=...`, 5-min replay rejection), SSRF-safe delivery with retries/backoff (`webhooks.py`), quiet-hours notifications, and 80%/100% SLA warnings (`notify.py`).
3. Implement tenant-scoped `POST /v1/tickets` (PII redaction, triage, tenant-scoped RAG/agent/HITL routing, coverage-gap logging), `/v1/tickets/{id}/*`, `/v1/config`, `/v1/webhooks`, and escalation release/auto-release + `ticket.resolved` webhook trigger.
4. Write `tests/unit/test_phase_t3_webhooks_hitl.py` covering Hard-tier tenant queue delivery (< 10s, isolated), signed webhook delivery, retry-to-FAILED, replay rejection, claim/release, and SLA/quiet-hours.
5. Verify `make test && make lint` and commit.

---

## Phase T2 Plan: Knowledge Base and Ingestion
1. Add `pypdf`, `python-docx`, `beautifulsoup4`, `python-multipart` to `pyproject.toml` and install; add MinIO/Mailpit to `docker-compose.yml`.
2. Add `Service`, `Document`, `DocumentVersion`, `IngestJob`, `CoverageGap` models + `DocChunk` metadata columns in `backend/db/models.py` and `0008_kb_ingestion_tables.py`.
3. Implement `backend/ingestion/`: SSRF guard (`ssrf.py`), file scanner (`scanner.py`), PDF/DOCX/MD/TXT/HTML/CSV parsers (`parsers.py`), heading-aware chunker (`chunker.py`), tenant-prefixed storage (`storage.py`), and status-machine pipeline with idempotency, zero-downtime versioning, and `valid_until` expiry enforcement (`pipeline.py`).
4. Expose `/v1/services`, `/v1/documents`, `/v1/documents/url`, `/v1/faq/import`, `/v1/ingest/status` in `backend/app/api_public/documents.py` and update `HybridRetriever` to block expired chunks.
5. Verify 20-page PDF fixture (< 60s), checksum no-op, expiry block, delete cleanup, SSRF/scanner/poisoned-doc security tests, and `make test && make lint`.

---

## Phase T1 Plan: Tenancy and Auth
1. Add `argon2-cffi==23.1.0` to `pyproject.toml` and install into `.venv`.
2. Add `Tenant`, `User`, `UserSession`, `ApiKey`, `AuditLog` tables and `tenant_id` columns + Postgres RLS policies in `backend/db/models.py` and `0007_tenancy_auth_tables.py`.
3. Implement `backend/tenancy/` (`TenantContext`, `set_rls_context`, `TenantRepository`) and `backend/auth/` (`argon2id` passwords, `tf_live_` SHA-256 API keys with rotation/grace/revoke, signup/verify/login/lockout, RBAC).
4. Add `/v1/auth/*`, `/v1/keys/*`, and tenant-scoped `/v1/escalations` + `/v1/runbooks` endpoints (404 on IDOR, never read `tenant_id` from caller input).
5. Write `tests/isolation/test_t1_isolation.py` covering cross-tenant isolation, canary strings, IDOR 404s, RBAC matrix, key rotation/revocation, and plaintext secret checks.

---

## Phase 6 Plan: Learning Flywheel
1. Add `Runbook`, `Cluster`, and `Experience` models in `backend/db/models.py` + Alembic migration `0006_flywheel_tables.py`.
2. Implement `backend/core/flywheel/`: effect-validation probes (`probes.py`), resolution embedding & clustering + `HIGH_RISK`-wins experience store (`experience.py`), and runbook drafter with `do_not` / `failed_hypotheses` + high-risk remediation stripping (`drafter.py`).
3. Add `GET /runbooks`, `POST /runbooks/{id}/approve`, and `POST /runbooks/{id}/reject` in `backend/app/api/runbooks.py` and wire approved runbooks into `HybridRetriever` for tier-drop resolution.
4. Write Phase 6 tests (`tests/unit/test_phase6_flywheel.py`): E2E 3+ resolutions → draft → approve → lower-tier RAG resolution; negative `INEFFECTIVE`/`HIGH_RISK` stripping; zero-leakage on `TEST` split.
5. Verify `make test && make lint` and commit.

---

## Phase 5 Plan: HITL Escalation
1. Add `Escalation`, `Resolution`, and `HandoffMetric` models + migration `0005_hitl_tables.py`.
2. Implement `backend/core/hitl/`: `EscalationPacket` schema + strict completeness validator (`schemas.py`), LLM/deterministic packet + DRAFT remediation builder (`builder.py`), and cross-family `context_judge` + handoff metrics (`metrics.py`).
3. Implement SLA-sorted HITL queue (`queue.py`) with alert-fatigue cap and REST endpoints (`GET /escalations`, `POST /escalations/{id}/claim`, `POST /escalations/{id}/resolve`) in `backend/app/api/escalations.py`.
4. Test escalation from all 7 stop reasons, validator completeness, claim/resolve, and context-preservation judge (> 0.90, transfer < 15s).
5. Verify `make test && make lint` + live judge check and commit.

---

## Phase 4 Plan: Moderate-Tier Agent Loop
1. Add `AgentRun`, `AgentStep`, `IncidentEntity`, and `IncidentEdge` models + migration `0004_agent_tables.py`.
2. Implement deterministic `log_filter.py` (±5 context, chatter summary, 300-line cap, prompt-injection sanitization).
3. Implement `ReadOnlyToolRegistry` (startup write-tool rejection, stage-subset enforcement, query dedup) and `TelemetryAdapter` (`tools.py`).
4. Implement light entity/edge incident state (`incident_state.py`) and LangGraph cyclic loop (`graph.py`) with two-step Groq tool/decision calls, bounds, plateau stop, `VERIFY` + `EvidenceVerifier` gate, and DB checkpointing/resume.
5. Write unit & safety tests (`tests/safety/test_agent_safety.py`, `tests/unit/test_phase4_agent.py`) + live Moderate eval (`eval/eval_agent.py` ≥ 70% root-cause gate).

---

## Phase 3 Plan: Low-Tier RAG + Claim–Evidence Layer
1. Add `DocChunk` and `Claim` models in `backend/db/models.py` + Alembic migration `0003_rag_evidence_tables.py`.
2. Build standalone `backend/core/evidence/`: deterministic 60% quote-overlap check (`overlap.py`), cross-family claim extractor & verifier (`extractor.py`), no cross-attribution, `VERIFIED`/`UNVERIFIED`/`FABRICATED_SUSPECT` labels, and auto-resolve gate.
3. Build `backend/core/rag/`: deterministic 384-dim embedder + hybrid vector/BM25 retriever (`retriever.py`), cited generator (`rag_answer`), and grounding gates (`engine.py`).
4. Write standalone unit tests for `core/evidence/` (including all 10 `bad_quote_cases.json`) and `core/rag/` (including adversarial unanswerable escalation).
5. Run live Groq RAG evaluation on Low-tier tickets (≥ 90% accuracy, 0 uncited answers) and commit.

---

## Phase 2 Plan: Triage Engine
1. Add `vaderSentiment==3.3.2` to `pyproject.toml` and install into `.venv`.
2. Add `Customer`, `Ticket`, `TriageDecision`, and `SentimentEvent` models in `backend/db/models.py` + Alembic migration `0002_triage_tables.py`.
3. Implement `backend/core/triage/`: Pydantic I/O schemas (`schemas.py`), VADER backstop + disagreement logic (`sentiment.py`), deterministic routing overrides (`overrides.py`), and `TriageEngine` with fail-safe escalation (`engine.py`).
4. Write unit tests for every override rule, VADER disagreement, repeat-contact flag, malformed-output fail-safe, and DB persistence.
5. Evaluate triage accuracy (routing ≥ 85%, sentiment ≥ 85%) against the seeded dataset (live Groq record/replay) and commit.

---

## Phase 1 Plan: Data and Mock World
1. Define 10 services, dependency graph, and 14 fault scenarios (including hardware, third-party, seen-family, and unseen-family) in `mock_telemetry/scenarios.py`.
2. Expose read-only telemetry endpoints (`/services/{service}/health|metrics|logs|deploys|dependencies`) in `mock_telemetry/main.py`.
3. Implement deterministic `eval/seed_data.py` (`seed=42`) generating 48 RAG docs, 156 labeled tickets (52 Low, 62 Moderate, 42 Hard; 70/30 train/test; sentiment nuances), 10 bad-quote fabrication cases, and hidden grading profiles in `eval/hidden_profiles/`.
4. Commit generated datasets and verify running `make seed` twice produces byte-identical files.
5. Add unit tests in `tests/unit/test_phase1_data.py` and verify `make test && make lint` pass.

---

## Phase 0 Plan: Foundation
1. Initialize git repository, `CLAUDE.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`.
2. Scaffold directory structure (`backend/`, `mock_telemetry/`, `baseline/`, `eval/`, `dashboard/`, `tests/`, `reports/`).
3. Add `config.yaml`, `pyproject.toml`, `Makefile`, `.env.example`, and `docker-compose.yml` (Postgres+pgvector, Redis, backend, mock_telemetry).
4. Implement `backend/llm/` with `capabilities.yaml`, Groq SDK wrapper (`client.py`), startup self-check, retry/backoff, rate limiter, record/replay cache, and call logger.
5. Add minimal `backend/app/main.py` (`/healthz`), SQLAlchemy base + Alembic migration for `llm_calls`, and `mock_telemetry` health endpoint.
6. Write unit tests for LLM wrapper, capability checks, malformed-output retry, and record/replay cache; run `pytest`, `ruff`, `mypy`.
