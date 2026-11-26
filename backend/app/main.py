from __future__ import annotations

from fastapi import FastAPI

from backend.app.api.escalations import router as escalations_router
from backend.app.api.runbooks import router as runbooks_router
from backend.app.api_dashboard.stats import router as v1_stats_router
from backend.app.api_public.auth import router as v1_auth_router
from backend.app.api_public.documents import router as v1_docs_router
from backend.app.api_public.tenant_ops import router as v1_tenant_router
from backend.app.api_public.tickets import router as v1_tickets_router
from backend.config import load_config

app = FastAPI(title="triage-flywheel", version="0.1.0")
app.include_router(escalations_router)
app.include_router(runbooks_router)
app.include_router(v1_auth_router)
app.include_router(v1_docs_router)
app.include_router(v1_tenant_router)
app.include_router(v1_stats_router)
app.include_router(v1_tickets_router)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    cfg = load_config()
    return {
        "status": "ok",
        "service": "backend",
        "cache_mode": cfg.llm.cache_mode,
    }
