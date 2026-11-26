from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.deps import get_db, require_api_key
from backend.core.flywheel import approve_runbook, reject_runbook
from backend.db.models import Runbook

router = APIRouter(
    prefix="/runbooks",
    tags=["runbooks"],
    dependencies=[Depends(require_api_key)],
)

DbSession = Annotated[Session, Depends(get_db)]


@router.get("")
def list_runbooks(db: DbSession, status: str | None = None) -> dict[str, Any]:
    stmt = select(Runbook)
    if status:
        stmt = stmt.where(Runbook.status == status.upper())
    rows = list(db.scalars(stmt.order_by(Runbook.created_at.desc())).all())
    return {
        "items": [
            {
                "id": r.id,
                "title": r.title,
                "trigger_signature": r.trigger_signature,
                "steps": r.steps_json,
                "do_not": r.do_not_json,
                "failed_hypotheses": r.failed_hypotheses_json,
                "status": r.status,
                "version": r.version,
            }
            for r in rows
        ]
    }


@router.post("/{runbook_id}/approve")
def approve(runbook_id: str, db: DbSession) -> dict[str, Any]:
    try:
        rb = approve_runbook(db, runbook_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"id": rb.id, "status": rb.status}


@router.post("/{runbook_id}/reject")
def reject(runbook_id: str, db: DbSession) -> dict[str, Any]:
    try:
        rb = reject_runbook(db, runbook_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"id": rb.id, "status": rb.status}
