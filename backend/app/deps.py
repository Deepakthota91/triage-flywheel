from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache
from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from backend.auth.keys import authenticate_api_key
from backend.auth.service import authenticate_session
from backend.config import load_config
from backend.db.models import Base
from backend.tenancy.context import TenantContext, set_rls_context


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    url = os.getenv("DATABASE_URL") or "sqlite:///./triage_dev.db"
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args)
    Base.metadata.create_all(engine)
    return engine


def get_db() -> Generator[Session, None, None]:
    session_local = sessionmaker(bind=get_engine(), autoflush=False, autocommit=False)
    with session_local() as session:
        yield session


DbSession = Annotated[Session, Depends(get_db)]


def require_api_key(x_api_key: str | None = Header(default=None)) -> str:
    cfg = load_config()
    expected = os.getenv("API_KEY") or cfg.api.get("default_api_key", "dev-triage-key")
    if x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")
    return x_api_key


def get_tenant_api_context(
    db: DbSession,
    x_api_key: str | None = Header(default=None),
) -> TenantContext:
    if not x_api_key:
        raise HTTPException(status_code=401, detail="Missing X-API-Key")
    ctx = authenticate_api_key(db, x_api_key)
    if ctx is None:
        raise HTTPException(status_code=401, detail="Invalid or revoked API key")
    set_rls_context(db, ctx.tenant_id)
    return ctx


def get_dashboard_session_context(
    request: Request,
    db: DbSession,
    tf_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> TenantContext:
    if not tf_session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    auth_res = authenticate_session(db, tf_session)
    if auth_res is None:
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    ctx, expected_csrf = auth_res
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if not x_csrf_token or x_csrf_token != expected_csrf:
            raise HTTPException(status_code=403, detail="CSRF token invalid or missing")
    set_rls_context(db, ctx.tenant_id)
    return ctx


def get_any_tenant_context(
    request: Request,
    db: DbSession,
    x_api_key: str | None = Header(default=None),
    tf_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> TenantContext:
    if x_api_key:
        return get_tenant_api_context(db=db, x_api_key=x_api_key)
    return get_dashboard_session_context(
        request=request, db=db, tf_session=tf_session, x_csrf_token=x_csrf_token
    )
