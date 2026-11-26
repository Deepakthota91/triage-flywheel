from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.hitl.metrics import check_no_reasked_questions
from backend.core.hitl.schemas import EscalationPacket, validate_escalation_packet
from backend.db.models import Escalation, HandoffMetric, Resolution, Ticket

SLA_DEADLINE_MINUTES: dict[str, int] = {
    "PLATINUM": 15,
    "GOLD": 60,
    "SILVER": 240,
    "BRONZE": 1440,
}


def enqueue_escalation(
    *,
    session: Session,
    ticket_id: str,
    sla_class: str,
    packet: EscalationPacket,
    transfer_seconds: float,
    context_score: float = 1.0,
) -> Escalation:
    validate_escalation_packet(packet)
    esc_id = f"esc_{uuid.uuid4().hex[:12]}"
    deadline = datetime.now(UTC) + timedelta(
        minutes=SLA_DEADLINE_MINUTES.get(sla_class, 1440)
    )
    row = Escalation(
        id=esc_id,
        ticket_id=ticket_id,
        reason=packet.stop_reason,
        packet_json=packet.model_dump(),
        status="OPEN",
        sla_deadline=deadline,
    )
    session.add(row)
    session.flush()

    session.add(
        HandoffMetric(
            escalation_id=esc_id,
            success=True,
            context_score=context_score,
            transfer_seconds=transfer_seconds,
            reason=packet.stop_reason,
        )
    )
    tkt = session.get(Ticket, ticket_id)
    if tkt is not None:
        tkt.status = "ESCALATED"
    session.commit()
    return row


def list_queue(session: Session, max_visible: int = 20) -> dict[str, Any]:
    rows = list(
        session.scalars(
            select(Escalation)
            .where(Escalation.status.in_(["OPEN", "CLAIMED"]))
            .order_by(Escalation.sla_deadline.asc())
        ).all()
    )
    visible = rows[:max_visible]
    lower_count = max(0, len(rows) - len(visible))
    return {
        "items": [
            {
                "id": r.id,
                "ticket_id": r.ticket_id,
                "reason": r.reason,
                "status": r.status,
                "claimed_by": r.claimed_by,
                "sla_deadline": r.sla_deadline.isoformat(),
                "packet": r.packet_json,
            }
            for r in visible
        ],
        "lower_priority_count": lower_count,
    }


def claim_escalation(session: Session, escalation_id: str, engineer: str) -> Escalation:
    row = session.get(Escalation, escalation_id)
    if row is None:
        raise KeyError(f"Escalation '{escalation_id}' not found")
    row.claimed_by = engineer
    row.claimed_at = datetime.now(UTC)
    row.status = "CLAIMED"
    session.commit()
    return row


def release_escalation(session: Session, escalation_id: str) -> Escalation:
    row = session.get(Escalation, escalation_id)
    if row is None:
        raise KeyError(f"Escalation '{escalation_id}' not found")
    row.claimed_by = None
    row.claimed_at = None
    row.status = "OPEN"
    session.commit()
    return row


def auto_release_stale_claims(
    session: Session, idle_minutes: int = 30, now: datetime | None = None
) -> int:
    ref_now = now or datetime.now(UTC)
    cutoff = ref_now - timedelta(minutes=idle_minutes)
    rows = list(
        session.scalars(select(Escalation).where(Escalation.status == "CLAIMED")).all()
    )
    released = 0
    for row in rows:
        if row.claimed_at is not None:
            claimed_dt = (
                row.claimed_at.replace(tzinfo=UTC)
                if row.claimed_at.tzinfo is None
                else row.claimed_at
            )
            if claimed_dt < cutoff:
                row.claimed_by = None
                row.claimed_at = None
                row.status = "OPEN"
                released += 1
    if released:
        session.commit()
    return released


def resolve_escalation(
    *,
    session: Session,
    escalation_id: str,
    root_cause: str,
    fix_steps: list[str],
    category: str,
    author: str = "engineer",
    human_reply: str = "",
) -> Resolution:
    row = session.get(Escalation, escalation_id)
    if row is None:
        raise KeyError(f"Escalation '{escalation_id}' not found")

    answered = row.packet_json.get("answered_client_questions", [])
    no_reask = check_no_reasked_questions(answered, human_reply)
    metric = session.scalars(
        select(HandoffMetric).where(HandoffMetric.escalation_id == escalation_id)
    ).first()
    if metric is not None and not no_reask:
        metric.success = False

    res = Resolution(
        id=f"res_{uuid.uuid4().hex[:12]}",
        ticket_id=row.ticket_id,
        root_cause=root_cause,
        fix_steps=fix_steps,
        category=category,
        effect_label="UNKNOWN",
        author=author,
    )
    session.add(res)
    row.status = "RESOLVED"
    tkt = session.get(Ticket, row.ticket_id)
    if tkt is not None:
        tkt.status = "RESOLVED"
        tkt.resolution_source = "HUMAN"
        tkt.resolved_at = datetime.now(UTC)
    session.commit()
    return res
