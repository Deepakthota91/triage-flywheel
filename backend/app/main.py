from __future__ import annotations

import os
import uuid
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.api.escalations import router as escalations_router
from backend.app.api.metrics import router as metrics_router
from backend.app.api.runbooks import router as runbooks_router
from backend.app.api.tickets import router as tickets_router
from backend.app.api_dashboard.stats import router as v1_stats_router
from backend.app.api_public.auth import router as v1_auth_router
from backend.app.api_public.documents import router as v1_docs_router
from backend.app.api_public.tenant_ops import router as v1_tenant_router
from backend.app.api_public.tickets import router as v1_tickets_router
from backend.config import load_config
from backend.tenancy.deletion import TenantRateLimiter

app = FastAPI(title="triage-flywheel", version="0.1.0")

_CORS_ORIGIN = os.getenv("DASHBOARD_ORIGIN", "http://localhost:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[_CORS_ORIGIN],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-CSRF-Token"],
)

_rate_limiter = TenantRateLimiter(max_rpm=int(os.getenv("TENANT_RPM_LIMIT", "120")))


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next: Any) -> Any:
    req_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:12]}"
    rate_key = request.headers.get("X-API-Key") or (
        request.client.host if request.client else "anon"
    )
    allowed, retry_after = _rate_limiter.check(rate_key)
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={
                "error": {
                    "code": "RATE_LIMITED",
                    "message": "Too many requests",
                    "request_id": req_id,
                }
            },
            headers={"Retry-After": str(retry_after), "X-Request-ID": req_id},
        )

    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'none'"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


app.include_router(escalations_router)
app.include_router(runbooks_router)
app.include_router(tickets_router)
app.include_router(metrics_router)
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
