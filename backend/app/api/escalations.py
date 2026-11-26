from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.deps import get_db, require_api_key
from backend.core.hitl.queue import claim_escalation, list_queue, resolve_escalation

DbSession = Annotated[Session, Depends(get_db)]

router = APIRouter(
    prefix="/escalations",
    tags=["escalations"],
    dependencies=[Depends(require_api_key)],
)


class ClaimRequest(BaseModel):
    engineer: str


class ResolveRequest(BaseModel):
    root_cause: str
    fix_steps: list[str]
    category: str
    author: str = "engineer"
    human_reply: str = ""


@router.get("")
def get_escalations(db: DbSession, max_visible: int = 20) -> dict[str, Any]:
    return list_queue(db, max_visible=max_visible)


@router.post("/{escalation_id}/claim")
def claim(escalation_id: str, req: ClaimRequest, db: DbSession) -> dict[str, Any]:
    try:
        row = claim_escalation(db, escalation_id, req.engineer)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"id": row.id, "status": row.status, "claimed_by": row.claimed_by}


@router.post("/{escalation_id}/resolve")
def resolve(escalation_id: str, req: ResolveRequest, db: DbSession) -> dict[str, Any]:
    try:
        res = resolve_escalation(
            session=db,
            escalation_id=escalation_id,
            root_cause=req.root_cause,
            fix_steps=req.fix_steps,
            category=req.category,
            author=req.author,
            human_reply=req.human_reply,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"resolution_id": res.id, "ticket_id": res.ticket_id, "status": "RESOLVED"}
