.PHONY: up down test test-live lint seed seed-tenants eval demo

PYTHON ?= $(shell if [ -x .venv/bin/python ]; then echo .venv/bin/python; else echo python3; fi)
PYTEST ?= $(shell if [ -x .venv/bin/pytest ]; then echo .venv/bin/pytest; else echo pytest; fi)
RUFF ?= $(shell if [ -x .venv/bin/ruff ]; then echo .venv/bin/ruff; else echo ruff; fi)
MYPY ?= $(shell if [ -x .venv/bin/mypy ]; then echo .venv/bin/mypy; else echo mypy; fi)

up:
	docker compose up -d --build

down:
	docker compose down

test:
	$(PYTEST) -m "not live"

test-live:
	$(PYTEST) -m "live"

lint:
	$(RUFF) check backend mock_telemetry tests
	$(MYPY) backend/llm backend/core backend/tenancy backend/auth backend/ingestion backend/notifications backend/stats

seed:
	$(PYTHON) -m eval.seed_data

seed-tenants:
	$(PYTHON) -m eval.seed_tenants

eval:
	$(PYTHON) -m eval.run_benchmark

demo:
	$(PYTHON) -m eval.demo
