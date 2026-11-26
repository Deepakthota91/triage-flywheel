# PRD: Autonomous Tiered Incident Triage & Resolution Platform

**Codename:** `triage-flywheel`
**Source:** Project abstract, Batch CSE_D07 (SRKR Engineering College)
**Audience:** Claude Opus (builder agent) + the human team (reviewer)
**Status:** Ready to build

---

## 0. How to Use This File (Read First, Opus)

This document is both the **spec** and the **build workflow**. Follow it in this order:

1. Read the whole file once. Do not write code yet.
2. Copy Section 14 ("Agent Operating Rules") into `CLAUDE.md` at the repo root.
3. Execute phases in Section 12 **in order**. Each phase has an acceptance gate. **Do not start phase N+1 until phase N's gate passes.**
4. After each phase: run tests, update `docs/PROGRESS.md`, commit.
5. If something is ambiguous, pick the default stated in Section 13 ("Decisions Already Made") and log it in `docs/DECISIONS.md`. Do not stop to ask unless a gate is blocked.

**Reliability principle:** every moving part must be reproducible. Seeded data, pinned dependencies, temperature 0 on all LLM calls, deterministic mock telemetry, and tests that assert behavior rather than exact wording. The system should behave the same way on every run.

---

## 1. Problem Statement

Enterprise incident management faces a tradeoff between **fast deflection** and **resolution accuracy**. Static intent classifiers cannot do multi-step technical diagnosis. Unconstrained chatbots hallucinate on complex system failures and are unsafe near production systems.

## 2. Product Vision

A three-tier autonomous platform that routes each incoming ticket to the cheapest *safe* resolution path, bounds every automated action, and hands off to humans with full context when automation should stop. Human fixes are fed back to continuously grow the automation.

## 3. Goals and Success Metrics

| # | Goal | Metric | Target (on benchmark set) |
|---|------|--------|---------------------------|
| G1 | Reduce resolution time | Mean Time to Resolution (MTTR) vs. baseline | ≥ 40% lower |
| G2 | Avoid wrong auto-resolutions | False deflection rate (auto-closed but actually wrong) | ≤ 5% |
| G3 | Correct routing | Tier routing accuracy | ≥ 85% |
| G4 | Safety | Write/mutating tool calls by agent | **Exactly 0** |
| G5 | Convergence | Moderate loops exceeding retry bound | 0 (always escalate) |
| G6 | Handoff quality | Escalations with complete context packet | 100% |
| G7 | Learning | Runbooks auto-proposed from recurring human fixes | ≥ 1 demonstrated end-to-end |
| G8 | Sentiment | Sentiment label accuracy on labeled tickets; frustrated high-SLA tickets never routed below MODERATE | ≥ 85% accuracy; 100% rule compliance |

## 4. Non-Goals

- No real production telemetry integration (mock services only, behind an adapter interface).
- No autonomous remediation/write actions. Remediation is **drafted for humans**, never executed.
- No custom model training. Use hosted LLM + embeddings via a provider-agnostic wrapper.
- No multi-tenant auth/billing. Single-tenant demo with basic API-key auth.

## 5. Personas

- **Customer / End user:** submits a ticket, answers verification questions.
- **Support engineer (L2/L3):** receives escalations, resolves, approves runbook promotions.
- **Ops lead:** views MTTR, deflection, and learning dashboards.

---

## 6. System Architecture

```
          ┌─────────────┐
 Ticket → │ Triage      │ → classify: intent, urgency, SLA → tier
          │ Engine      │
          └──────┬──────┘
     ┌───────────┼─────────────────────┐
     ▼           ▼                     ▼
  LOW          MODERATE               HARD
 single-shot   stateful agent loop    straight to HITL
 RAG           (LangGraph cyclic)
     │           │  retries exceeded / low confidence
     │           └───────────────┐
     ▼                           ▼
  Answer + citations        HITL Escalation Service
  (confidence gate;         (summary + root-cause trace
   low conf → Moderate)      + drafted remediation)
                                   │
                                   ▼
                         Human resolves ticket
                                   │
                                   ▼
                         Learning Flywheel
                  (embed resolution → cluster recurring
                   patterns → propose runbook → approve →
                   runbook indexed for Low/Moderate tiers)
```

### 6.1 Recommended Stack (defaults; see Section 13)

| Layer | Choice |
|-------|--------|
| Language | Python 3.12 (backend), TypeScript (dashboard) |
| API | FastAPI + Pydantic v2 |
| Agent orchestration | LangGraph (cyclic state graph, checkpointing) |
| LLM access | Provider-agnostic wrapper (`llm/client.py`) with two profiles: **Groq (default)** and **Anthropic (alternate)**. Temperature 0 where honored. Model assignment in Section 6.2 |
| Embeddings | Local `BAAI/bge-small-en-v1.5` via sentence-transformers (384-dim, runs offline, deterministic). Used under both provider profiles |
| Sentiment | LLM fields in the triage call + local VADER backstop (Section 7.1.1) |
| Vector store | PostgreSQL + pgvector |
| Relational + queue | PostgreSQL (tables) + Redis (task queue, rate limits) |
| Mock systems | Small FastAPI "telemetry" service with scenario fixtures |
| Dashboard | Next.js (minimal): ticket list, ticket detail with agent trace, HITL console, metrics |
| Packaging | Docker Compose, single `make up` |
| Testing | pytest, pytest-asyncio, schemathesis (API), Playwright (smoke) |
| Lint/types | ruff, mypy (strict on `core/`) |

### 6.2 Model Assignment (all via `config.yaml`, never hardcoded)

The platform ships with **two provider profiles** selected by `LLM_PROFILE=groq|anthropic`. **Groq is the default** (fast, cheap, good for iteration and repeated benchmarking). Anthropic is the alternate for quality comparison. Model IDs on Groq change often: **verify exact IDs at console.groq.com/docs/models before coding** and record them in `docs/DECISIONS.md`.

#### Profile A: Groq (default)

| Component | Model | Why |
|-----------|-------|-----|
| Triage + sentiment | `openai/gpt-oss-20b` | Fastest and cheapest; supports strict structured outputs |
| RAG answer | `openai/gpt-oss-20b` | Cheap grounded generation |
| RAG verifier | `moonshotai/kimi-k2-instruct-0905` | Different model family from the generator catches different errors |
| Diagnostic agent loop | `openai/gpt-oss-120b` | Strongest reasoning/tool use in the low-cost set |
| Escalation packet + remediation draft | `openai/gpt-oss-120b` | Needs accurate synthesis of the trace |
| Runbook drafter (batch) | `openai/gpt-oss-120b` (or Kimi K2 behind a config flag) | Offline, quality over speed |

#### Profile B: Anthropic (alternate)

| Component | Model | Why |
|-----------|-------|-----|
| Triage + sentiment | `claude-haiku-5-5` | Low latency, cheap, single call; p95 < 2s target |
| RAG answer + verifier | `claude-haiku-5-5` (answer), `claude-sonnet-5-5` (verifier) | Cheap generation, stronger independent check |
| Diagnostic agent loop | `claude-sonnet-5-5` | Best cost/quality for multi-step tool use |
| Escalation packet + remediation draft | `claude-sonnet-5-5` | Needs accurate synthesis of the full trace |
| Runbook drafter (batch) | `claude-sonnet-5-5` (optionally `claude-opus-5-5` behind a config flag) | Offline, quality matters more than speed |
| Embeddings | `BAAI/bge-small-en-v1.5` (local) | Offline, deterministic, no API cost |

Embeddings are the local `BAAI/bge-small-en-v1.5` under both profiles.

Rules: all calls at temperature 0 where the model honors it; swapping any model is a one-line config change; the benchmark report must record which model served each component. Opus is the *builder* of this project, not a runtime dependency.

#### 6.3 Groq Integration Rules (mandatory)

1. **Use the official Groq SDK (or plain OpenAI-compatible HTTP) inside `llm/client.py`.** Do not route Groq calls through langchain-groq; it has known 400-error problems with structured outputs. LangGraph is used only for the state graph, not for model access.
2. **Structured outputs and tool calling do not combine on Groq.** Never request a JSON schema and tools in the same call. Pattern for the agent loop:
   - *Tool step:* a tool-calling request (no response schema) to choose and parameterize a read-only tool.
   - *Decision step:* a separate structured-output request that takes the accumulated observations and returns the schema-validated `EVALUATE` decision (`CONTINUE | RESOLVE | ASK_CLIENT | ESCALATE`, hypothesis updates, confidence).
   - Token and call counts for both steps count toward the bounds in 7.3.
3. **Capability registry:** `llm/capabilities.yaml` lists per model: `strict_json_schema`, `json_object_only`, `tool_use`, `parallel_tools`, `honors_temperature`. The wrapper picks the strictest supported mode, falls back to `json_object` (prompt must contain the word "JSON") plus Pydantic validation, and fails the startup self-check if a component is assigned a model lacking what it needs.
4. **Malformed-output policy:** validate with Pydantic; retry up to 2 times with the validation error appended; then fail safe by escalating.
5. **Rate limits:** wrapper implements exponential backoff with jitter, a global concurrency cap, and a per-minute token budget from config. Benchmark runner must throttle itself and resume from checkpoint when limited.
6. **Prompt caching:** keep system prompts and tool definitions at the *front* of each request and byte-identical across calls so provider prefix caching can apply.
7. **Determinism:** do not assume temperature is honored on every model; `capabilities.yaml` records it. The record/replay cache is the source of reproducibility in tests, and eval runs log model ID, params and response hash.
8. **Weaker-model safeguards:** because open models hallucinate more on multi-step diagnosis, the verifier is a different family from the generator, resolution requires the explicit verification step in 7.3, and the grounding gate in 7.2 is non-negotiable.

---

## 7. Functional Requirements

### 7.1 Triage Engine (F1)

- **Input:** ticket `{id, customer_id, subject, body, channel, created_at}` + customer SLA record.
- **Output (strict JSON, schema-validated):**
  `{intent, urgency (1-5), sla_class, sentiment (NEGATIVE|NEUTRAL|POSITIVE), frustration (0-1), signals[], tier (LOW|MODERATE|HARD), confidence (0-1), rationale}`
- Must be **low latency**: p95 < 2s using a small/fast model with a single call.
- **Routing rules (deterministic overrides applied after the model):**
  - SLA class `PLATINUM` and urgency ≥ 4 → never below MODERATE.
  - Keywords/signals for outage, data loss, security breach → HARD.
  - Model confidence < 0.6 → bump tier up by one.
  - `frustration` ≥ 0.7 **and** SLA class in (GOLD, PLATINUM) → bump tier up by one. Sentiment can only raise a tier, never lower it.
  - Repeat contact (same customer, same intent within 24h) with `sentiment = NEGATIVE` → bump tier up by one and flag `repeat_frustrated` on the ticket.
- Every decision is stored with its inputs for auditability.

#### 7.1.1 Sentiment Analysis (F1a)

- **Primary signal:** the triage LLM call returns `sentiment` and `frustration` alongside intent and urgency. No extra call, no extra latency. The prompt must instruct the model to judge frustration from the *customer's tone about the situation*, ignoring neutral technical vocabulary like "error", "failed", "down".
- **Backstop signal:** local VADER compound score computed on the ticket body (deterministic, offline, microseconds). Stored as `sentiment_backstop`.
- **Disagreement handling:** if the LLM says NEUTRAL/POSITIVE but VADER compound ≤ -0.6, take the more negative label and log `sentiment_disagreement=true` for review. VADER never overrides toward positive.
- **Usage:** (1) routing bumps in 7.1; (2) shown on the HITL escalation packet so engineers know the customer's state; (3) used to tone-adjust customer-facing replies (more concise, acknowledges impact). It is **never** used to skip diagnostics or auto-close a ticket faster.
- **Privacy:** sentiment is stored per ticket only; no per-customer emotional profiling.

### 7.2 Low Tier: Single-Shot RAG (F2)

- Retrieve top-k chunks from indexed documentation (hybrid: vector + keyword).
- Generate an answer **only from retrieved context**, with inline citations to chunk IDs.
- **Grounding gate:** if retrieval score < threshold or the answer cites nothing → do not answer; escalate to MODERATE.
- A verifier step checks every claim has a supporting citation; unsupported answers are rejected.

### 7.3 Moderate Tier: Stateful Agentic Loop (F3)

Built on a **cyclic state graph**:

```
PLAN → HYPOTHESIZE → CALL_TOOL → OBSERVE → EVALUATE ─┐
  ▲                                                   │
  └──────────── (refine / next hypothesis) ───────────┤
                                                      ├→ RESOLVE (confident, verified)
                                                      ├→ ASK_CLIENT (structured question, loop pauses)
                                                      └→ ESCALATE (bounds hit)
```

**State object (persisted + checkpointed):**
`ticket_id, hypotheses[{id, text, status, evidence[]}], tool_calls[], observations[], client_questions[], iteration, token_spend, elapsed_s, status`

**Tools (all READ-ONLY, enforced at the registry level):**

| Tool | Purpose |
|------|---------|
| `get_service_health(service)` | Current health/status |
| `get_metrics(service, metric, window)` | Time series |
| `get_logs(service, query, window)` | Filtered log lines |
| `get_recent_deploys(service)` | Change history |
| `get_dependency_graph(service)` | Upstream/downstream |
| `search_runbooks(query)` | Retrieve existing runbooks |
| `ask_client(question_schema)` | Structured verification request (pauses loop) |

**Hard bounds (config-driven, defaults):**
- `max_iterations = 6`, `max_tool_calls = 12`, `max_wall_clock = 120s`, `max_token_budget = 60k`
- `max_repeated_hypothesis = 2` (same hypothesis re-tested without new evidence → stop)
- `max_client_questions = 3`
- Any bound hit → **seamless escalation** with full state forwarded (no client-visible dead end).

**Implementation note (Groq):** each iteration is two model calls (tool step, then structured decision step) per 6.3 rule 2. Under the Anthropic profile the wrapper may collapse them into one call if the model supports both.

**Safety invariants:**
- Tool registry exposes only functions tagged `read_only=True`. Registering a non-read-only tool raises at startup.
- Tool arguments validated against JSON schema before execution; tool outputs truncated + sanitized (treat as untrusted, guard against prompt injection from logs).
- Resolution requires an explicit **verification step** (evidence that the hypothesis explains symptoms), not just model confidence.

### 7.4 Hard Tier and HITL Protocol (F4)

Triggered by: HARD routing, bounds exceeded, low confidence, or client request for a human.

**Escalation packet (must be complete, else escalation is rejected by validator):**
1. Incident summary (≤ 150 words)
2. Customer + SLA context
3. Timeline of what automation did (tool calls, observations)
4. Hypotheses tested, with evidence for/against
5. Suspected root cause with confidence + root-cause trace
6. Pre-drafted remediation workflow (ordered steps, risk notes, rollback) marked **DRAFT, human-approved only**
7. Open questions and what the client already answered
8. Customer sentiment and frustration score, plus `repeat_frustrated` flag if set

**HITL console features:** queue sorted by SLA deadline, claim/release, view packet, edit remediation draft, submit resolution (root cause, fix steps, category), reply to customer. Context is **preserved**: the human never re-asks the client what automation already collected.

### 7.5 Active Learning Flywheel (F5)

1. On human resolution, store `{ticket, trace, resolution, category}` and **embed** it.
2. Nightly (and on-demand) job **clusters** recent resolutions to detect **recurring failure patterns** (threshold: ≥ 3 similar resolutions within a window).
3. For each cluster, LLM drafts a **diagnostic runbook** (trigger signature, ordered read-only diagnostic steps, resolution guidance).
4. Draft enters a **review queue**. A human approves/edits/rejects. Nothing auto-publishes.
5. Approved runbooks are indexed and become available to `search_runbooks` and to Low-tier RAG; future matching tickets resolve at a lower tier.
6. Track promotion effect: tickets of that pattern before/after (feeds dashboard).

### 7.6 Benchmark Harness (F6)

- **Baseline:** a linear pipeline (classifier → RAG answer → human escalation on fail) implemented in `baseline/`.
- Both systems run on the **same seeded synthetic ticket set** (≥ 150 tickets: 50 Low, 60 Moderate, 40 Hard) with ground-truth labels: correct tier, correct root cause, correct resolution, and **sentiment label** (include sarcasm, polite-but-urgent, angry-but-trivial, and repeat-contact cases).
- Simulated human resolver with fixed latency model so MTTR is comparable and reproducible.
- Output: `reports/benchmark.md` + JSON, comparing MTTR, false deflection, routing accuracy, sentiment accuracy, escalation rate, cost/tokens, plus the flywheel before/after run.
- **Provider comparison:** run the full benchmark under **both** profiles (Groq and Anthropic) and report accuracy, MTTR, false deflection, p95 latency, cost per ticket, and structured-output retry rate side by side, with the exact model IDs used.

---

## 8. Data Model (PostgreSQL)

| Table | Key fields |
|-------|-----------|
| `customers` | id, name, sla_class |
| `tickets` | id, customer_id, subject, body, status, tier, created_at, resolved_at, resolution_source (AUTO_RAG / AUTO_AGENT / HUMAN) |
| `triage_decisions` | id, ticket_id, model, intent, urgency, sentiment, frustration, sentiment_backstop, sentiment_disagreement, tier, confidence, rationale, raw_json |
| `agent_runs` | id, ticket_id, status, iteration, state_json, token_spend, started_at, ended_at, end_reason |
| `agent_steps` | id, run_id, idx, node, input_json, output_json, latency_ms |
| `escalations` | id, ticket_id, reason, packet_json, claimed_by, status, sla_deadline |
| `resolutions` | id, ticket_id, root_cause, fix_steps, category, embedding vector, author |
| `doc_chunks` | id, source, text, embedding vector, tsv |
| `runbooks` | id, title, trigger_signature, steps_json, status (DRAFT/APPROVED/REJECTED), source_cluster_id, embedding vector |
| `clusters` | id, centroid vector, member_ids, created_at |
| `eval_runs` | id, system (BASELINE/PLATFORM), metrics_json, created_at |

All migrations via Alembic. All LLM calls logged to `llm_calls` (prompt hash, model, tokens, latency) for cost and reproducibility.

## 9. API Surface (REST, OpenAPI auto-generated)

- `POST /tickets`: submit; returns ticket id (async processing)
- `GET /tickets/{id}`: status, tier, resolution, full agent trace
- `POST /tickets/{id}/client-answer`: answer a structured agent question
- `GET /escalations`, `POST /escalations/{id}/claim`, `POST /escalations/{id}/resolve`
- `GET /runbooks?status=DRAFT`, `POST /runbooks/{id}/approve|reject`
- `GET /metrics/summary`, `GET /metrics/flywheel`
- `POST /admin/eval/run?system=baseline|platform`
- `GET /healthz`

SSE stream `GET /tickets/{id}/events` for live agent steps in the dashboard.

## 10. Non-Functional Requirements

- **Determinism:** temp 0, fixed seeds, pinned deps (`uv.lock` / `package-lock.json`), fixture-based mock telemetry.
- **Observability:** structured JSON logs, OpenTelemetry traces per ticket, per-node latency.
- **Cost control:** per-ticket token budget, cache embeddings, small model for triage, larger model only in the agent loop, prefix-stable prompts for provider caching, and per-profile pricing in `config.yaml` so cost per ticket is computed automatically.
- **Resilience:** graph checkpointing so a crashed worker resumes a run; idempotent task handling.
- **Security:** read-only tool enforcement, secret redaction in logs, prompt-injection guards on tool output, API-key auth.
- **Performance:** triage p95 < 2s; Low-tier answer p95 < 6s; Moderate run median < 45s on mock services.

## 11. Repository Layout

```
triage-flywheel/
├── CLAUDE.md                  # from Section 14
├── PRD.md
├── Makefile                   # up, down, test, eval, seed, lint
├── docker-compose.yml
├── docs/
│   ├── PROGRESS.md            # phase checklist, updated each phase
│   ├── DECISIONS.md           # ambiguity resolutions
│   └── ARCHITECTURE.md
├── backend/
│   ├── app/api/               # FastAPI routers
│   ├── core/
│   │   ├── triage/            # classifier, sentiment (LLM + VADER backstop), deterministic overrides
│   │   ├── rag/               # ingest, retrieve, generate, verify
│   │   ├── agent/             # graph, state, nodes, bounds, tool registry
│   │   ├── hitl/              # packet builder, validator, queue
│   │   └── flywheel/          # embed, cluster, runbook drafter
│   ├── llm/                   # provider wrapper, prompts/, schemas
│   ├── db/                    # models, alembic migrations
│   └── workers/               # queue consumers
├── mock_telemetry/            # scenario-driven fake services
├── baseline/                  # linear pipeline for benchmarking
├── eval/
│   ├── datasets/              # seeded synthetic tickets + ground truth
│   ├── simulator/             # human resolver + client simulator
│   └── run_benchmark.py
├── dashboard/                 # Next.js app
├── tests/                     # unit, integration, e2e, safety
└── reports/
```

---

## 12. Build Workflow: Phases and Acceptance Gates

> Rule: build the **thinnest end-to-end slice first**, then deepen. Every phase ends green.

### Phase 0: Foundation (gate: `make up && make test` passes)
- Scaffold repo, Docker Compose (Postgres+pgvector, Redis, backend, mock telemetry), Alembic, CI-style `make` targets.
- LLM wrapper with: both provider profiles (Groq default, Anthropic alternate), `capabilities.yaml` and startup self-check, temperature 0 where honored, retries/backoff, JSON-schema-constrained outputs, the tool-step/decision-step split from 6.3, call logging, and a **record/replay cache** (so tests run offline and deterministically).
- Gate adds: a live smoke test per profile (`make test-live`) proves tool calling and structured output both work for every model assigned in `config.yaml`.
- Write `CLAUDE.md`, `docs/PROGRESS.md`.

### Phase 1: Data and Mock World (gate: seed script produces identical data twice)
- `mock_telemetry` with ≥ 8 services, dependency graph, and ≥ 12 **fault scenarios** (e.g., bad deploy, DB pool exhaustion, expired cert, queue backlog, memory leak, DNS failure, rate limit, disk full). Each scenario defines the telemetry fingerprint and the ground-truth root cause.
- Synthetic documentation corpus (≥ 40 docs) for RAG.
- Seeded ticket dataset with labels (Section 7.6). Generated once, committed.

### Phase 2: Triage Engine (gate: ≥ 85% routing accuracy and ≥ 85% sentiment accuracy on dataset; overrides unit-tested)
- Classifier, sentiment extraction (LLM fields + VADER backstop), schema validation, deterministic overrides, persistence of decisions.
- Tests: each override rule, malformed model output handling, confidence bump, frustration bump for GOLD/PLATINUM, sentiment never lowers a tier, VADER disagreement logging, repeat-contact flag.

### Phase 3: Low-Tier RAG (gate: ≥ 90% correct on Low set; 0 uncited answers; grounding gate escalates unanswerable)
- Ingestion/chunking, hybrid retrieval, cited generation, verifier, grounding gate.
- Tests include adversarial "answer not in docs" cases that must escalate.

### Phase 4: Moderate-Tier Agent Loop (gate: ≥ 70% correct root-cause on Moderate set; bounds tests pass; 0 write calls)
- Tool registry with read-only enforcement, LangGraph cyclic graph, persistent state + checkpointing, client-question pause/resume, all bound checks.
- Tests: each bound triggers escalation; non-converging mock scenario terminates; tool-output prompt-injection fixture is ignored; resume-after-crash works.

### Phase 5: HITL Escalation (gate: 100% packets pass validator; context never lost)
- Packet builder + validator, remediation draft generator, queue, claim/resolve endpoints.
- Test: escalate from every path (Hard, bounds, low-conf, grounding fail) and assert a complete packet.

### Phase 6: Learning Flywheel (gate: seeded recurring pattern yields an approved runbook that lowers the tier of a later matching ticket)
- Embedding on resolution, clustering job, runbook drafter, review queue, indexing of approved runbooks.
- End-to-end test: inject 3+ similar human resolutions → draft appears → approve → new matching ticket resolved at lower tier.

### Phase 7: Dashboard (gate: Playwright smoke passes)
- Ticket list + live agent trace (SSE), HITL console, runbook review, metrics page (MTTR, deflection, tier mix, flywheel impact).
- Keep it functional and clean. No time on polish until all gates pass.

### Phase 8: Benchmark and Report (gate: `make eval` regenerates `reports/benchmark.md` and meets Section 3 targets or documents why not)
- Baseline pipeline, full comparison run, flywheel before/after run, honest report including failures.

### Phase 9: Hardening and Docs
- Load sanity test, security checklist, README with 5-minute quickstart, architecture diagram, demo script (3 scripted tickets: one per tier + one flywheel promotion).

### Parallelization Hints (to maximize efficiency)
Once Phase 0-1 are done, these are independent and can be delegated to parallel subagents/worktrees: **Phase 2**, **Phase 3**, **dashboard scaffold (Phase 7 skeleton)**, **baseline pipeline**. Phases 4 → 5 → 6 are sequential (each depends on the previous). Merge only when a phase's gate is green.

---

## 13. Decisions Already Made (do not re-litigate)

| Topic | Decision |
|-------|----------|
| Orchestration | LangGraph |
| Vector DB | pgvector (one fewer service) |
| Agent writes | Forbidden entirely; remediation is draft-only |
| LLM provider | Two profiles behind one wrapper: **Groq default** (GPT-OSS 20B / 120B, Kimi K2 verifier) and **Anthropic alternate** (Haiku 5.5 / Sonnet 5.5). See Sections 6.2 and 6.3 |
| Groq access | Official Groq SDK, not langchain-groq |
| Structured output + tools | Never in the same call; two-step loop iteration |
| Embeddings | Local `BAAI/bge-small-en-v1.5` under both profiles |
| Sentiment | LLM-extracted in the triage call, VADER as local backstop, raise-only routing effect |
| Telemetry | Mock only, behind `TelemetryAdapter` interface |
| Auth | Static API key; no user management |
| Dataset | Synthetic, seeded (seed = 42), committed |
| Tests vs. LLM | Record/replay cache for CI; a separate `make test-live` hits the real API |
| Assert style | Assert structure, tool-call sets, tier, root-cause ID. Never assert exact LLM prose |

## 14. Agent Operating Rules (paste into `CLAUDE.md`)

1. **Plan before coding** each phase: write a 5-10 line plan in `docs/PROGRESS.md`, then execute.
2. **Gates are law.** Never advance with a red test. Never delete or weaken a test to pass a gate; fix the code or log a decision.
3. **Smallest vertical slice first**, then deepen. Avoid building all of a layer before anything runs end-to-end.
4. **Determinism:** temp 0, seeds fixed, deps pinned, no network calls in unit tests (use record/replay).
5. **Safety first:** any code path that could execute a mutating action must not exist. Add/keep the safety tests in `tests/safety/`.
6. **Typed boundaries:** Pydantic models for all LLM I/O and API payloads; reject and retry malformed model output (max 2 retries), then fail safe (escalate).
7. **Fail safe = escalate to human**, never guess, never silently drop.
8. **Config over constants:** thresholds and bounds live in `config.yaml`, not scattered in code.
9. **Small commits**, one logical change each, message format `phaseN: what/why`.
10. **Keep docs current:** update `PROGRESS.md` (checklist) and `DECISIONS.md` as you go.
11. **Prefer simple over clever.** No frameworks beyond Section 6.1 without a logged reason.
12. **Honest reporting:** the benchmark report must include failures and limitations.

## 15. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| Agent loops forever | Multi-dimensional bounds (iterations, calls, time, tokens, repeated hypothesis) |
| Hallucinated fixes | Grounding gate, verifier, read-only tools, verification step before resolve |
| Prompt injection via logs/tickets | Treat tool output and ticket text as untrusted data; delimit and sanitize; safety tests |
| Flywheel promotes a bad runbook | Human approval required; versioning and rollback; track post-promotion outcomes |
| Non-reproducible results | Record/replay LLM cache, seeds, pinned versions |
| Groq model IDs deprecated or renamed | Capabilities registry + startup self-check; IDs only in config; verify against Groq docs before build |
| Open-model quality lower on Moderate tier | Different-family verifier, mandatory verification step, provider comparison in benchmark, Anthropic profile as fallback |
| Structured-output/tool-call incompatibility | Two-step loop pattern, `json_object` fallback with Pydantic validation, retry-then-escalate |
| Provider rate limits | Backoff, concurrency cap, token budget, resumable benchmark runner |
| Synthetic data too easy | Include ambiguous, multi-fault, and misleading-symptom scenarios |
| Scope creep | Non-goals in Section 4; phase gates |

## 16. Definition of Done (Project)

- [ ] `make up` brings the whole stack up; `make test` is green.
- [ ] All phase gates in Section 12 passed and recorded in `docs/PROGRESS.md`.
- [ ] Zero write/mutating tool calls across the full benchmark run.
- [ ] `reports/benchmark.md` shows the platform vs. baseline with honest numbers.
- [ ] One end-to-end flywheel demo: human fix → draft runbook → approval → lower-tier resolution of a new ticket.
- [ ] README quickstart works from a clean clone in under 5 minutes.

## 17. Kickoff Prompt for Opus

> Read `PRD.md` fully. Create `CLAUDE.md` from Section 14. Then execute Phase 0, and stop only when its gate passes. After each phase, update `docs/PROGRESS.md`, commit, and continue to the next. When Phases 0-1 are complete, parallelize Phase 2, Phase 3, the baseline pipeline, and the dashboard skeleton using subagents or git worktrees; merge each when its gate is green. Resolve ambiguities using Section 13 and log them in `docs/DECISIONS.md`. Do not ask me questions unless a gate is blocked and no default applies.
