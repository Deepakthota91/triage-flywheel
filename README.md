# Triage Flywheel (`triage-flywheel`)

Multi-tenant autonomous tiered incident triage, grounded RAG, bounded LangGraph diagnosis, HITL escalation, and active learning flywheel.

## Architecture
- **Triage Engine (`backend/core/triage/`):** `openai/gpt-oss-20b` classifier + local VADER sentiment backstop + deterministic SLA/hardware/third-party overrides.
- **Low Tier (`backend/core/rag/` & `backend/core/evidence/`):** Hybrid vector + BM25 retrieval (with tenant & `valid_until` expiry filters) + cross-family (`qwen/qwen3.8-27b`) Claim–Evidence 60% quote-overlap verification.
- **Moderate Tier (`backend/core/agent/`):** LangGraph cyclic loop (`SCOPE → DIAGNOSE → VERIFY → DRAFT`) with read-only tools, deterministic log filtering, bounds (`max_iterations=4`), plateau stop, and DB checkpointing.
- **Hard Tier & HITL (`backend/core/hitl/` & `backend/notifications/`):** Complete 10-field escalation packets, SLA-sorted tenant queues, and HMAC-SHA256 signed webhooks (`X-TF-Signature`).
- **Learning Flywheel (`backend/core/flywheel/`):** Read-only effect probes (`EFFECTIVE` / `INEFFECTIVE`), clustering, `HIGH_RISK` step stripping, and admin-approved runbook indexing.
- **Dashboard & Public Site (`dashboard/`):** Next.js 15 App Router (`/`, `/signup`, `/login`, `/docs`, `/status`, `/dashboard`).

## 5-Minute Quickstart

1. **Configure environment:**
   ```bash
   cp .env.example .env
   # Add your GROQ_API_KEY in .env
   ```
2. **Start infrastructure & APIs (Docker):**
   ```bash
   make up
   ```
3. **Run offline test suite & strict linters:**
   ```bash
   make test && make lint
   ```
4. **Generate benchmark & ablation report (`reports/benchmark.md`):**
   ```bash
   make eval
   ```
5. **Run the scripted 3-tier + flywheel demo & seed demo agencies:**
   ```bash
   make demo
   make seed-tenants
   ```
6. **Start the Next.js dashboard & public website:**
   ```bash
   cd dashboard && npm install && npm run dev
   # Open http://localhost:3000
   ```
