# Architecture & Build Decisions (`triage-flywheel`)

| Date | Topic | Decision | Rationale |
|------|-------|----------|-----------|
| 2026-11-26 | Spec Source | Use `PRD no antropic.md` as the authoritative spec | User explicitly pointed to `PRD no antropic.md` (Groq-only runtime, no Anthropic runtime dependency). |
| 2026-11-26 | Python Version | Use Python 3.13 (`/opt/homebrew/bin/python3.13`) locally, `python:3.12-slim` in Docker | Local machine has 3.11, 3.13, 3.14 (no 3.12); `requires-python = ">=3.12"` supports both 3.12 in Docker and 3.13 locally. |
| 2026-11-26 | Package Manager | Standard `venv` + `pip` locally (with `pyproject.toml` pinned deps) | `uv` is not installed on this machine; `Makefile` supports both `uv` if present or `.venv` fallback. |
| 2026-11-26 | Docker / Live Groq | Write full `docker-compose.yml` and `make test-live`, verify offline unit tests locally | `docker` is not installed on this machine and `GROQ_API_KEY` is not yet configured; offline tests use the record/replay cache and SQLite/in-memory where needed until Postgres/Docker are available. |
| 2026-11-26 | Groq Model IDs | `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, and `qwen/qwen3.8-27b` (verifier/judge/fallback) | Verified via Groq `/models` API: `openai/gpt-oss-20b` and `openai/gpt-oss-120b` are active; `moonshotai/kimi-k2-instruct-0905` is unavailable (`model_not_found`), so `qwen/qwen3.8-27b` serves as the cross-family verifier/judge. |
| 2026-11-26 | RAG Retrieval Threshold | Set `rag.retrieval_score_threshold` to `0.25` in `config.yaml` | Hybrid BM25 + vector scores for genuine Low-tier matches ranged `0.28-0.35` due to query-length IDF normalization; `0.25` avoids false escalations while Gate 2 (`unanswerable`) and Gate 3 (`EvidenceVerifier`) still catch 100% of out-of-docs queries. |
| 2026-11-26 | Agency Platform Amendments | Combined `PRD_Agency_Platform.md` (Section 1.3) with core PRD | Added multi-tenancy (`tenant_id` + Postgres RLS), per-tenant API keys (`tf_live_...` SHA-256) & dashboard sessions (`argon2id`), per-tenant KB/ingestion, per-tenant HITL queue/webhooks, and per-tenant flywheel. Billing remains out of scope. |
