from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select

from backend.app.deps import DbSession, require_api_key
from backend.config import load_config
from backend.core.agent import ModerateAgentRunner
from backend.core.triage import TriageEngine, TriageInput
from backend.db.models import (
    AgentRun,
    AgentStep,
    Claim,
    Customer,
    Resolution,
    SentimentEvent,
    Ticket,
    TriageDecision,
)

router = APIRouter(
    prefix="/tickets",
    tags=["tickets"],
    dependencies=[Depends(require_api_key)],
)


class TicketSubmitReq(BaseModel):
    customer_id: str = "cust_001"
    sla_class: str = "GOLD"
    subject: str
    body: str
    channel: str = "web"
    is_repeat_contact: bool = False


class ClientAnswerReq(BaseModel):
    answer: str


@router.post("", status_code=202)
def submit_ticket(req: TicketSubmitReq, db: DbSession) -> dict[str, Any]:
    if db.get(Customer, req.customer_id) is None:
        db.add(Customer(id=req.customer_id, name=req.customer_id, sla_class=req.sla_class))
        db.flush()

    tkt_id = f"tkt_{uuid.uuid4().hex[:12]}"
    t_in = TriageInput(
        id=tkt_id,
        customer_id=req.customer_id,
        subject=req.subject,
        body=req.body,
        channel=req.channel,
        created_at=datetime.now(UTC).isoformat(),
        sla_class=req.sla_class,  # type: ignore[arg-type]
        is_repeat_contact=req.is_repeat_contact,
    )
    engine = TriageEngine(config=load_config())
    res = engine.classify(t_in)
    engine.persist(db, t_in, res)
    return {"ticket_id": tkt_id, "status": "OPEN", "tier": res.tier}


@router.get("")
def list_tickets(db: DbSession, limit: int = 50) -> dict[str, Any]:
    rows = list(
        db.scalars(select(Ticket).order_by(Ticket.created_at.desc()).limit(limit)).all()
    )
    return {
        "items": [
            {
                "id": t.id,
                "customer_id": t.customer_id,
                "subject": t.subject,
                "status": t.status,
                "tier": t.tier,
                "resolution_source": t.resolution_source,
                "created_at": t.created_at.isoformat(),
            }
            for t in rows
        ]
    }


@router.get("/{ticket_id}")
def get_ticket_detail(ticket_id: str, db: DbSession) -> dict[str, Any]:
    tkt = db.get(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Ticket not found")

    triage = db.scalars(
        select(TriageDecision)
        .where(TriageDecision.ticket_id == ticket_id)
        .order_by(TriageDecision.created_at.desc())
    ).first()
    runs = list(
        db.scalars(
            select(AgentRun).where(AgentRun.ticket_id == ticket_id)
        ).all()
    )
    run_ids = [r.id for r in runs]
    steps = (
        list(
            db.scalars(
                select(AgentStep)
                .where(AgentStep.run_id.in_(run_ids))
                .order_by(AgentStep.idx.asc())
            ).all()
        )
        if run_ids
        else []
    )
    claims = list(
        db.scalars(select(Claim).where(Claim.ticket_id == ticket_id)).all()
    )
    sentiment_events = list(
        db.scalars(select(SentimentEvent).where(SentimentEvent.ticket_id == ticket_id)).all()
    )
    resolution = db.scalars(
        select(Resolution).where(Resolution.ticket_id == ticket_id)
    ).first()

    return {
        "id": tkt.id,
        "customer_id": tkt.customer_id,
        "subject": tkt.subject,
        "body": tkt.body,
        "status": tkt.status,
        "tier": tkt.tier,
        "resolution_source": tkt.resolution_source,
        "triage": triage.raw_json if triage else None,
        "agent_runs": [
            {
                "id": r.id,
                "status": r.status,
                "iteration": r.iteration,
                "token_spend": r.token_spend,
                "end_reason": r.end_reason,
            }
            for r in runs
        ],
        "agent_steps": [
            {
                "id": s.id,
                "run_id": s.run_id,
                "idx": s.idx,
                "node": s.node,
                "input": s.input_json,
                "output": s.output_json,
                "latency_ms": s.latency_ms,
            }
            for s in steps
        ],
        "claims": [
            {
                "source_type": c.source_type,
                "source_ref": c.source_ref,
                "claim_text": c.claim_text,
                "evidence_quote": c.evidence_quote,
                "overlap_ratio": c.overlap_ratio,
                "status": c.status,
            }
            for c in claims
        ],
        "sentiment_events": [
            {"point": e.point, "sentiment": e.sentiment, "frustration": e.frustration}
            for e in sentiment_events
        ],
        "resolution": (
            {
                "id": resolution.id,
                "root_cause": resolution.root_cause,
                "fix_steps": resolution.fix_steps,
                "effect_label": resolution.effect_label,
            }
            if resolution
            else None
        ),
    }


@router.post("/{ticket_id}/client-answer")
def answer_client_question(
    ticket_id: str, req: ClientAnswerReq, db: DbSession
) -> dict[str, Any]:
    tkt = db.get(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    run = db.scalars(
        select(AgentRun)
        .where(AgentRun.ticket_id == ticket_id, AgentRun.status == "AWAITING_CLIENT")
        .order_by(AgentRun.started_at.desc())
    ).first()
    if run is None:
        raise HTTPException(status_code=409, detail="No paused agent run awaiting client answer")

    runner = ModerateAgentRunner(config=load_config())
    res = runner.resume(session=db, run_id=run.id, client_answer=req.answer)
    return {
        "ticket_id": ticket_id,
        "run_id": res.run_id,
        "status": res.status,
        "end_reason": res.end_reason,
    }


@router.get("/{ticket_id}/events")
def stream_ticket_events(ticket_id: str, db: DbSession) -> StreamingResponse:
    tkt = db.get(Ticket, ticket_id)
    if tkt is None:
        raise HTTPException(status_code=404, detail="Ticket not found")

    runs = list(db.scalars(select(AgentRun).where(AgentRun.ticket_id == ticket_id)).all())
    run_ids = [r.id for r in runs]
    steps = (
        list(
            db.scalars(
                select(AgentStep)
                .where(AgentStep.run_id.in_(run_ids))
                .order_by(AgentStep.idx.asc())
            ).all()
        )
        if run_ids
        else []
    )

    def _event_gen() -> Any:
        status_payload = json.dumps({"ticket_id": tkt.id, "status": tkt.status, "tier": tkt.tier})
        yield f"event: status\ndata: {status_payload}\n\n"
        for st in steps:
            step_payload = json.dumps(
                {
                    "idx": st.idx,
                    "node": st.node,
                    "output": st.output_json,
                    "latency_ms": st.latency_ms,
                }
            )
            yield f"event: step\ndata: {step_payload}\n\n"

    return StreamingResponse(_event_gen(), media_type="text/event-stream")
