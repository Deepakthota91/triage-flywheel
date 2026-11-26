from __future__ import annotations

import csv
import io
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy import select

from backend.app.deps import DbSession, get_any_tenant_context
from backend.db.models import Ticket
from backend.stats import (
    compute_overview_stats,
    get_coverage_gaps,
    record_csv_export_audit,
)
from backend.tenancy.context import TenantContext

router = APIRouter(prefix="/v1", tags=["v1-stats-dashboard"])
AnyCtx = Annotated[TenantContext, Depends(get_any_tenant_context)]


@router.get("/stats/overview")
def overview_stats(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    return compute_overview_stats(session=db, ctx=ctx)


@router.get("/stats/coverage-gaps")
def coverage_gaps(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    return {"items": get_coverage_gaps(session=db, ctx=ctx)}


@router.get("/tickets")
def list_tenant_tickets(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    rows = list(
        db.scalars(
            select(Ticket)
            .where(Ticket.tenant_id == ctx.tenant_id)
            .order_by(Ticket.created_at.desc())
        ).all()
    )
    return {
        "items": [
            {
                "id": t.id,
                "subject": t.subject,
                "status": t.status,
                "tier": t.tier,
                "resolution_source": t.resolution_source,
                "created_at": t.created_at.isoformat(),
            }
            for t in rows
        ]
    }


@router.get("/tickets/export.csv")
def export_tickets_csv(ctx: AnyCtx, db: DbSession) -> PlainTextResponse:
    rows = list(
        db.scalars(
            select(Ticket)
            .where(Ticket.tenant_id == ctx.tenant_id)
            .order_by(Ticket.created_at.desc())
        ).all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "subject", "status", "tier", "resolution_source", "created_at"])
    for t in rows:
        writer.writerow(
            [
                t.id,
                t.subject,
                t.status,
                t.tier or "",
                t.resolution_source or "",
                t.created_at.isoformat(),
            ]
        )
    record_csv_export_audit(db, ctx, len(rows))
    return PlainTextResponse(content=buf.getvalue(), media_type="text/csv")
