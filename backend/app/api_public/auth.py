from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.app.deps import DbSession, get_dashboard_session_context
from backend.auth.keys import create_api_key, revoke_api_key, rotate_api_key
from backend.auth.passwords import hash_password
from backend.auth.service import (
    AuthError,
    RBACError,
    login_user,
    require_role,
    signup_tenant,
    verify_email,
)
from backend.db.models import ApiKey, Tenant, User, UserSession
from backend.tenancy.context import TenantContext

router = APIRouter(prefix="/v1", tags=["v1-auth"])
SessionCtx = Annotated[TenantContext, Depends(get_dashboard_session_context)]


class SignupRequest(BaseModel):
    agency_name: str = Field(min_length=2, max_length=128)
    email: str = Field(min_length=5, max_length=256)
    password: str = Field(min_length=8, max_length=128)


class VerifyRequest(BaseModel):
    verification_token: str


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/auth/signup", status_code=201)
def signup(req: SignupRequest, db: DbSession) -> dict[str, Any]:
    try:
        return signup_tenant(
            session=db,
            agency_name=req.agency_name,
            email=req.email,
            password=req.password,
        )
    except AuthError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/auth/verify")
def verify(req: VerifyRequest, db: DbSession) -> dict[str, Any]:
    try:
        return verify_email(session=db, verification_token=req.verification_token)
    except AuthError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/auth/login")
def login(
    req: LoginRequest, request: Request, response: Response, db: DbSession
) -> dict[str, Any]:
    ip = request.client.host if request.client else ""
    ua = request.headers.get("user-agent", "")
    try:
        res = login_user(
            session=db,
            email=req.email,
            password=req.password,
            ip=ip,
            user_agent=ua,
        )
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

    response.set_cookie(
        key="tf_session",
        value=res["session_token"],
        httponly=True,
        samesite="lax",
    )
    return {
        "csrf_token": res["csrf_token"],
        "tenant_id": res["tenant_id"],
        "role": res["role"],
    }


@router.post("/keys/{key_id}/rotate")
def rotate_key(key_id: str, ctx: SessionCtx, db: DbSession) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
        new_row, full_key = rotate_api_key(session=db, ctx=ctx, key_id=key_id)
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"id": new_row.id, "prefix": new_row.prefix, "api_key": full_key}


@router.post("/keys/{key_id}/revoke")
def revoke_key(key_id: str, ctx: SessionCtx, db: DbSession) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
        row = revoke_api_key(session=db, ctx=ctx, key_id=key_id)
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"id": row.id, "revoked": True}


class CreateKeyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    scopes: list[str] = Field(default_factory=lambda: ["tickets:write", "tickets:read"])


class InviteStaffRequest(BaseModel):
    email: str = Field(min_length=5, max_length=256)
    role: str = Field(pattern="^(ADMIN|RESOLVER|VIEWER)$")
    password: str = Field(default="TempPass123!", min_length=8, max_length=128)


@router.get("/auth/session")
def current_session(ctx: SessionCtx, db: DbSession) -> dict[str, Any]:
    tenant = db.scalar(select(Tenant).where(Tenant.id == ctx.tenant_id))
    user = db.scalar(select(User).where(User.id == ctx.actor_id))
    return {
        "user": {
            "id": ctx.actor_id,
            "email": user.email if user else "",
            "role": ctx.role,
            "tenant_id": ctx.tenant_id,
            "tenant_name": tenant.name if tenant else "",
        }
    }


@router.post("/auth/logout", status_code=204)
def logout(
    response: Response,
    db: DbSession,
    tf_session: str | None = Cookie(default=None),
) -> Response:
    if tf_session:
        sess = db.scalar(select(UserSession).where(UserSession.id == tf_session))
        if sess is not None:
            db.delete(sess)
            db.commit()
    response.delete_cookie(key="tf_session", path="/")
    response.status_code = 204
    return response


@router.get("/keys")
def list_keys(ctx: SessionCtx, db: DbSession) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    rows = list(
        db.scalars(
            select(ApiKey)
            .where(ApiKey.tenant_id == ctx.tenant_id)
            .order_by(ApiKey.created_at.desc())
        ).all()
    )
    return {
        "items": [
            {
                "id": k.id,
                "name": k.name,
                "prefix": k.prefix,
                "scopes": k.scopes,
                "created_at": k.created_at.isoformat(),
                "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
                "grace_until": k.grace_until.isoformat() if k.grace_until else None,
                "revoked_at": k.revoked_at.isoformat() if k.revoked_at else None,
            }
            for k in rows
        ]
    }


@router.post("/keys", status_code=201)
def create_key_endpoint(
    req: CreateKeyRequest, ctx: SessionCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    row, full_key = create_api_key(
        session=db,
        tenant_id=ctx.tenant_id,
        name=req.name,
        created_by=ctx.actor_id,
        scopes=req.scopes,
    )
    return {
        "key": {
            "id": row.id,
            "name": row.name,
            "prefix": row.prefix,
            "scopes": row.scopes,
            "created_at": row.created_at.isoformat(),
            "last_used_at": None,
            "grace_until": None,
            "revoked_at": None,
        },
        "full_key": full_key,
    }


@router.get("/staff")
def list_staff(ctx: SessionCtx, db: DbSession) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    rows = list(
        db.scalars(select(User).where(User.tenant_id == ctx.tenant_id)).all()
    )
    return {
        "items": [
            {
                "id": u.id,
                "email": u.email,
                "role": u.role,
                "active": u.active,
                "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            }
            for u in rows
        ]
    }


@router.post("/staff", status_code=201)
def invite_staff(
    req: InviteStaffRequest, ctx: SessionCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    existing = db.scalar(select(User).where(User.email == req.email.lower().strip()))
    if existing is not None:
        raise HTTPException(status_code=400, detail="Email is already registered")
    user = User(
        id=f"usr_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        email=req.email.lower().strip(),
        password_hash=hash_password(req.password),
        role=req.role,
        email_verified_at=datetime.now(UTC),
        active=True,
    )
    db.add(user)
    db.commit()
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "active": user.active,
        "last_login_at": None,
    }


@router.get("/status")
def platform_status() -> dict[str, Any]:
    now = datetime.now(UTC).isoformat()
    return {
        "overall": "OPERATIONAL",
        "components": [
            {"name": "Public Ticket & Ingestion API", "state": "OPERATIONAL", "updated_at": now},
            {"name": "Document Processing Worker", "state": "OPERATIONAL", "updated_at": now},
            {"name": "Signed Webhook Delivery", "state": "OPERATIONAL", "updated_at": now},
        ],
        "incidents": [],
    }
