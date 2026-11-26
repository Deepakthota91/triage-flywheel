from __future__ import annotations

import re
import time
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.app.deps import DbSession, get_any_tenant_context
from backend.auth.service import RBACError, require_role
from backend.config import load_config
from backend.core.hitl import EscalationPacketBuilder
from backend.core.hitl.queue import enqueue_escalation
from backend.core.triage import TriageEngine, TriageInput
from backend.db.models import (
    Customer,
    TenantConfig,
    Ticket,
    TicketFeedback,
    WebhookDelivery,
    WebhookEndpoint,
)
from backend.ingestion import SSRFError
from backend.notifications import (
    create_webhook_endpoint,
    deliver_webhook_event,
    send_escalation_notification,
)
from backend.tenancy.context import TenantContext, TenantRepository

router = APIRouter(prefix="/v1", tags=["v1-tickets-config"])

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"\+?\d[\d\s\-()]{7,}\d")


def redact_pii(text: str) -> str:
    no_email = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    return _PHONE_RE.sub("[REDACTED_PHONE]", no_email)


class TicketCreateReq(BaseModel):
    external_id: str = ""
    customer_ref: str
    subject: str
    body: str
    channel: str = "api"
    sla_class: str = "GOLD"
    language: str = "en"
    service_hint: str | None = None


class FeedbackReq(BaseModel):
    helpful: bool
    comment: str = ""


class ConfigUpdateReq(BaseModel):
    display_name: str = "Agency"
    scope_statement: str = ""
    tone: str = "friendly"
    languages: list[str] = Field(default_factory=lambda: ["en"])
    sla_rules: dict[str, int] = Field(
        default_factory=lambda: {"PLATINUM": 15, "GOLD": 60, "SILVER": 240, "BRONZE": 1440}
    )
    escalation_contacts: dict[str, Any] = Field(default_factory=dict)
    quiet_hours: dict[str, Any] = Field(default_factory=dict)
    retention_days: int = 180
    telemetry_adapter: dict[str, Any] | None = None


class WebhookCreateReq(BaseModel):
    url: str
    events: list[str] = Field(default_factory=list)


@router.post("/tickets", status_code=202)
def submit_ticket(
    req: TicketCreateReq,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    cust_id = f"{ctx.tenant_id}:{req.customer_ref}"
    if db.get(Customer, cust_id) is None:
        db.add(
            Customer(
                id=cust_id,
                tenant_id=ctx.tenant_id,
                name=req.customer_ref,
                sla_class=req.sla_class,
            )
        )
        db.flush()

    tkt_id = f"tkt_{uuid.uuid4().hex[:12]}"
    tkt = Ticket(
        id=tkt_id,
        tenant_id=ctx.tenant_id,
        customer_id=cust_id,
        subject=req.subject,
        body=redact_pii(req.body),
        channel=req.channel,
        status="OPEN",
    )
    db.add(tkt)
    db.commit()

    # Run triage (replay cache or deterministic fallback if uncached offline)
    t_in = TriageInput(
        id=tkt_id,
        customer_id=cust_id,
        subject=req.subject,
        body=req.body,
        channel=req.channel,
        created_at=datetime.now(UTC).isoformat(),
        sla_class=req.sla_class,  # type: ignore[arg-type]
    )
    triage_res = TriageEngine(config=load_config()).classify(t_in)
    tkt.tier = triage_res.tier
    db.commit()

    esc_id: str | None = None
    if triage_res.tier == "HARD":
        t0 = time.perf_counter()
        pkt = EscalationPacketBuilder().build(
            ticket=t_in,
            triage=triage_res,
            stop_reason=(
                "HARDWARE_OR_THIRD_PARTY"
                if triage_res.fault_type in {"HARDWARE", "THIRD_PARTY"}
                else "HARD_TIER"
            ),
        )
        esc = enqueue_escalation(
            session=db,
            ticket_id=tkt_id,
            sla_class=req.sla_class,
            packet=pkt,
            transfer_seconds=time.perf_counter() - t0,
        )
        esc.tenant_id = ctx.tenant_id
        db.commit()
        esc_id = esc.id
        send_escalation_notification(session=db, ctx=ctx, event="ticket.escalated")
        deliver_webhook_event(
            session=db,
            ctx=ctx,
            event_type="ticket.escalated",
            data={"ticket_id": tkt_id, "escalation_id": esc_id, "tier": "HARD"},
        )

    return {
        "ticket_id": tkt_id,
        "status": tkt.status,
        "tier": tkt.tier,
        "escalation_id": esc_id,
    }


@router.get("/tickets/{ticket_id}")
def get_ticket(
    ticket_id: str,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    tkt = repo.get_by_id(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Not found")
    return {
        "id": tkt.id,
        "status": tkt.status,
        "tier": tkt.tier,
        "subject": tkt.subject,
        "resolution_source": tkt.resolution_source,
    }


@router.post("/tickets/{ticket_id}/request-human")
def request_human(
    ticket_id: str,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    tkt = repo.get_by_id(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Not found")
    cust = db.get(Customer, tkt.customer_id)
    sla = cust.sla_class if cust else "GOLD"
    t_in = TriageInput(
        id=tkt.id,
        customer_id=tkt.customer_id,
        subject=tkt.subject,
        body=tkt.body,
        channel=tkt.channel,
        created_at=tkt.created_at.isoformat(),
        sla_class=sla,  # type: ignore[arg-type]
    )
    from backend.core.triage.schemas import TriageResult

    tr = TriageResult(
        ticket_id=tkt.id,
        model="human_request",
        intent="customer_requested_human",
        urgency=4,
        sla_class=sla,  # type: ignore[arg-type]
        fault_type="UNKNOWN",
        sentiment="NEUTRAL",
        frustration=0.5,
        sentiment_backstop=0.0,
        sentiment_disagreement=False,
        signals=["customer_requested_human"],
        tier="HARD",
        confidence=1.0,
        rationale="Customer requested a human agent.",
        repeat_frustrated=False,
        applied_overrides=[],
    )
    pkt = EscalationPacketBuilder().build(
        ticket=t_in, triage=tr, stop_reason="CUSTOMER_REQUESTED_HUMAN"
    )
    esc = enqueue_escalation(
        session=db, ticket_id=tkt.id, sla_class=sla, packet=pkt, transfer_seconds=0.05
    )
    esc.tenant_id = ctx.tenant_id
    db.commit()
    return {"ticket_id": tkt.id, "escalation_id": esc.id, "status": "ESCALATED"}


@router.post("/tickets/{ticket_id}/feedback")
def submit_feedback(
    ticket_id: str,
    req: FeedbackReq,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    tkt = repo.get_by_id(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Not found")
    fb = TicketFeedback(
        id=f"fb_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        ticket_id=ticket_id,
        helpful=req.helpful,
        comment=req.comment,
    )
    db.add(fb)
    db.commit()
    return {"id": fb.id, "helpful": fb.helpful}


@router.get("/tickets/{ticket_id}/events")
def ticket_events(
    ticket_id: str,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> StreamingResponse:
    repo = TenantRepository(db, ctx)
    tkt = repo.get_by_id(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Not found")

    def _stream() -> Any:
        yield f"data: {{\"ticket_id\": \"{tkt.id}\", \"status\": \"{tkt.status}\"}}\n\n"

    return StreamingResponse(_stream(), media_type="text/event-stream")


@router.put("/config")
def update_config(
    req: ConfigUpdateReq,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    cfg = db.get(TenantConfig, ctx.tenant_id)
    if cfg is None:
        cfg = TenantConfig(tenant_id=ctx.tenant_id)
        db.add(cfg)
    cfg.display_name = req.display_name
    cfg.scope_statement = req.scope_statement
    cfg.tone = req.tone
    cfg.languages = req.languages
    cfg.sla_rules_json = req.sla_rules
    cfg.escalation_contacts_json = req.escalation_contacts
    cfg.quiet_hours_json = req.quiet_hours
    cfg.retention_days = req.retention_days
    cfg.telemetry_adapter_json = req.telemetry_adapter
    db.commit()
    return {"tenant_id": ctx.tenant_id, "display_name": cfg.display_name}


@router.get("/config")
def get_config(
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    cfg = db.get(TenantConfig, ctx.tenant_id)
    if cfg is None:
        return {"tenant_id": ctx.tenant_id, "display_name": "Agency", "tone": "friendly"}
    return {
        "tenant_id": cfg.tenant_id,
        "display_name": cfg.display_name,
        "scope_statement": cfg.scope_statement,
        "tone": cfg.tone,
        "has_telemetry": cfg.telemetry_adapter_json is not None,
    }


@router.post("/webhooks", status_code=201)
def add_webhook(
    req: WebhookCreateReq,
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    try:
        ep, secret = create_webhook_endpoint(
            session=db, ctx=ctx, url=req.url, events=req.events
        )
    except SSRFError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"id": ep.id, "url": ep.url, "signing_secret": secret}


@router.get("/webhooks")
def list_webhooks(
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    rows = list(
        db.scalars(
            select(WebhookEndpoint).where(WebhookEndpoint.tenant_id == ctx.tenant_id)
        ).all()
    )
    return {
        "items": [
            {"id": r.id, "url": r.url, "events": r.events, "active": r.active}
            for r in rows
        ]
    }


@router.get("/webhooks/deliveries")
def list_deliveries(
    db: DbSession,
    ctx: TenantContext = Depends(get_any_tenant_context),  # noqa: B008
) -> dict[str, Any]:
    rows = list(
        db.scalars(
            select(WebhookDelivery).where(WebhookDelivery.tenant_id == ctx.tenant_id)
        ).all()
    )
    return {
        "items": [
            {
                "id": d.id,
                "event_type": d.event_type,
                "status": d.status,
                "attempts": d.attempts,
                "last_status_code": d.last_status_code,
            }
            for d in rows
        ]
    }
