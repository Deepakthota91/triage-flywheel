# Build Progress (`triage-flywheel`)

## Phase Checklist
- [x] Phase 0: Foundation (offline `make test` & `make lint` green; `make up` requires Docker, `make test-live` requires `GROQ_API_KEY`)
- [ ] Phase 1: Data and Mock World
- [ ] Phase 2: Triage Engine
- [ ] Phase 3: Low-Tier RAG + Claim–Evidence Layer
- [ ] Phase 4: Moderate-Tier Agent Loop
- [ ] Phase 5: HITL Escalation
- [ ] Phase 6: Learning Flywheel
- [ ] Phase 7: Dashboard
- [ ] Phase 8: Benchmark and Report
- [ ] Phase 9: Hardening and Docs

---

## Phase 0 Plan: Foundation
1. Initialize git repository, `CLAUDE.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`.
2. Scaffold directory structure (`backend/`, `mock_telemetry/`, `baseline/`, `eval/`, `dashboard/`, `tests/`, `reports/`).
3. Add `config.yaml`, `pyproject.toml`, `Makefile`, `.env.example`, and `docker-compose.yml` (Postgres+pgvector, Redis, backend, mock_telemetry).
4. Implement `backend/llm/` with `capabilities.yaml`, Groq SDK wrapper (`client.py`), startup self-check, retry/backoff, rate limiter, record/replay cache, and call logger.
5. Add minimal `backend/app/main.py` (`/healthz`), SQLAlchemy base + Alembic migration for `llm_calls`, and `mock_telemetry` health endpoint.
6. Write unit tests for LLM wrapper, capability checks, malformed-output retry, and record/replay cache; run `pytest`, `ruff`, `mypy`.
