from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from backend.app.deps import DbSession, get_any_tenant_context
from backend.auth.service import RBACError, require_role
from backend.core.hitl.queue import claim_escalation, release_escalation, resolve_escalation
from backend.db.models import Escalation, Runbook
from backend.notifications import deliver_webhook_event
from backend.tenancy.context import TenantContext, TenantRepository
from backend.tenancy.deletion import delete_tenant_and_issue_receipt

router = APIRouter(prefix="/v1", tags=["v1-tenant"])
AnyCtx = Annotated[TenantContext, Depends(get_any_tenant_context)]


class ClaimReq(BaseModel):
    engineer: str


class ResolveReq(BaseModel):
    root_cause: str
    fix_steps: list[str]
    category: str
    human_reply: str = ""


@router.get("/escalations")
def list_tenant_escalations(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    stmt = (
        select(Escalation)
        .where(
            Escalation.tenant_id == ctx.tenant_id,
            Escalation.status.in_(["OPEN", "CLAIMED"]),
        )
        .order_by(Escalation.sla_deadline.asc())
    )
    rows = list(db.scalars(stmt).all())
    return {
        "items": [
            {
                "id": r.id,
                "ticket_id": r.ticket_id,
                "reason": r.reason,
                "status": r.status,
                "claimed_by": r.claimed_by,
                "packet": r.packet_json,
            }
            for r in rows
        ]
    }


@router.post("/escalations/{escalation_id}/claim")
def claim_tenant_escalation(
    escalation_id: str, req: ClaimReq, ctx: AnyCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN", "RESOLVER"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    repo = TenantRepository(db, ctx)
    esc = repo.get_by_id(Escalation, escalation_id)
    if esc is None:
        raise HTTPException(status_code=404, detail="Not found")
    row = claim_escalation(db, escalation_id, req.engineer)
    return {"id": row.id, "status": row.status, "claimed_by": row.claimed_by}


@router.post("/escalations/{escalation_id}/release")
def release_tenant_escalation(
    escalation_id: str, ctx: AnyCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN", "RESOLVER"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    repo = TenantRepository(db, ctx)
    esc = repo.get_by_id(Escalation, escalation_id)
    if esc is None:
        raise HTTPException(status_code=404, detail="Not found")
    row = release_escalation(db, escalation_id)
    return {"id": row.id, "status": row.status}


@router.post("/escalations/{escalation_id}/resolve")
def resolve_tenant_escalation(
    escalation_id: str, req: ResolveReq, ctx: AnyCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN", "RESOLVER"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    repo = TenantRepository(db, ctx)
    esc = repo.get_by_id(Escalation, escalation_id)
    if esc is None:
        raise HTTPException(status_code=404, detail="Not found")
    res = resolve_escalation(
        session=db,
        escalation_id=escalation_id,
        root_cause=req.root_cause,
        fix_steps=req.fix_steps,
        category=req.category,
        author=ctx.actor_id,
        human_reply=req.human_reply,
    )
    res.tenant_id = ctx.tenant_id
    db.commit()
    deliver_webhook_event(
        session=db,
        ctx=ctx,
        event_type="ticket.resolved",
        data={
            "ticket_id": res.ticket_id,
            "resolution_id": res.id,
            "reply": req.human_reply,
        },
    )
    return {"resolution_id": res.id, "status": "RESOLVED"}


@router.get("/runbooks")
def list_tenant_runbooks(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    rows = repo.list_all(Runbook)
    return {
        "items": [
            {
                "id": r.id,
                "title": r.title,
                "status": r.status,
                "steps": r.steps_json,
            }
            for r in rows
        ]
    }


@router.post("/runbooks/{runbook_id}/approve")
def approve_tenant_runbook(
    runbook_id: str, ctx: AnyCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    repo = TenantRepository(db, ctx)
    rb = repo.get_by_id(Runbook, runbook_id)
    if rb is None:
        raise HTTPException(status_code=404, detail="Not found")
    rb.status = "APPROVED"
    db.commit()
    return {"id": rb.id, "status": rb.status}


@router.post("/runbooks/{runbook_id}/reject")
def reject_tenant_runbook(
    runbook_id: str, ctx: AnyCtx, db: DbSession
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    repo = TenantRepository(db, ctx)
    rb = repo.get_by_id(Runbook, runbook_id)
    if rb is None:
        raise HTTPException(status_code=404, detail="Not found")
    rb.status = "REJECTED"
    db.commit()
    return {"id": rb.id, "status": rb.status}


@router.delete("/tenant")
def delete_my_tenant(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return delete_tenant_and_issue_receipt(session=db, ctx=ctx)
