from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from backend.app.deps import DbSession, get_dashboard_session_context
from backend.auth.keys import revoke_api_key, rotate_api_key
from backend.auth.service import (
    AuthError,
    RBACError,
    login_user,
    require_role,
    signup_tenant,
    verify_email,
)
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
