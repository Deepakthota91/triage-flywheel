from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.db.models import (
    AuditLog,
    CoverageGap,
    Escalation,
    LLMCall,
    SentimentEvent,
    Ticket,
    TicketFeedback,
)
from backend.tenancy.context import TenantContext, set_rls_context


def _aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


def compute_overview_stats(
    *,
    session: Session,
    ctx: TenantContext,
    since: datetime | None = None,
    until: datetime | None = None,
) -> dict[str, Any]:
    """Compute Section 10.1 Overview statistics strictly for `ctx.tenant_id`.

    Metric definitions:
    - raised: Tickets created in range, split by tier (LOW, MODERATE, HARD).
    - auto_resolved: Closed by AUTO_RAG or AUTO_AGENT with no human touch.
    - human_resolved: Closed by a HUMAN resolver.
    - open: Not yet closed, split into AUTOMATION_RUNNING, WAITING_CLIENT,
      IN_HUMAN_QUEUE, CLAIMED.
    - escalated: Tickets moved to human queue with reason breakdown.
    - deflection_rate: auto_resolved / raised.
    - reopen_negative_feedback_rate: auto_resolved with helpful=false / auto_resolved.
    - mean_tt_resolution_seconds: Mean (resolved_at - created_at) overall and by auto vs human.
    - sla_compliance: Resolved before sla_deadline / resolved escalations, plus breach count.
    - sentiment: Distribution at INTAKE and mean trajectory delta.
    - cost_per_ticket: Sum of llm_calls.cost_usd for tenant / raised.
    """
    set_rls_context(session, ctx.tenant_id)
    stmt = select(Ticket).where(Ticket.tenant_id == ctx.tenant_id)
    if since is not None:
        stmt = stmt.where(Ticket.created_at >= since)
    if until is not None:
        stmt = stmt.where(Ticket.created_at <= until)
    tickets = list(session.scalars(stmt).all())

    raised_total = len(tickets)
    by_tier = {"LOW": 0, "MODERATE": 0, "HARD": 0, "UNASSIGNED": 0}
    auto_resolved = 0
    human_resolved = 0
    open_counts = {
        "AUTOMATION_RUNNING": 0,
        "WAITING_CLIENT": 0,
        "IN_HUMAN_QUEUE": 0,
        "CLAIMED": 0,
    }

    auto_durations: list[float] = []
    human_durations: list[float] = []
    auto_ids: set[str] = set()

    for t in tickets:
        t_tier = t.tier if t.tier in {"LOW", "MODERATE", "HARD"} else "UNASSIGNED"
        by_tier[t_tier] += 1

        if t.status == "RESOLVED":
            if t.resolution_source in {"AUTO_RAG", "AUTO_AGENT"}:
                auto_resolved += 1
                auto_ids.add(t.id)
                if t.resolved_at is not None:
                    auto_durations.append(
                        max(0.0, (_aware(t.resolved_at) - _aware(t.created_at)).total_seconds())
                    )
            elif t.resolution_source == "HUMAN":
                human_resolved += 1
                if t.resolved_at is not None:
                    human_durations.append(
                        max(0.0, (_aware(t.resolved_at) - _aware(t.created_at)).total_seconds())
                    )
        else:
            if t.status == "AWAITING_CLIENT":
                open_counts["WAITING_CLIENT"] += 1
            elif t.status == "ESCALATED":
                open_counts["IN_HUMAN_QUEUE"] += 1
            elif t.status == "CLAIMED":
                open_counts["CLAIMED"] += 1
            else:
                open_counts["AUTOMATION_RUNNING"] += 1

    escs = list(
        session.scalars(
            select(Escalation).where(Escalation.tenant_id == ctx.tenant_id)
        ).all()
    )
    esc_reasons: dict[str, int] = {}
    sla_checked = 0
    sla_compliant = 0
    sla_breaches = 0
    for e in escs:
        esc_reasons[e.reason] = esc_reasons.get(e.reason, 0) + 1
        if e.status == "CLAIMED":
            open_counts["CLAIMED"] += 1
        if e.status == "RESOLVED":
            tkt = next((t for t in tickets if t.id == e.ticket_id), None)
            if tkt is not None and tkt.resolved_at is not None:
                sla_checked += 1
                if _aware(tkt.resolved_at) <= _aware(e.sla_deadline):
                    sla_compliant += 1
                else:
                    sla_breaches += 1

    # Negative feedback on auto-resolved tickets
    fbs = list(
        session.scalars(
            select(TicketFeedback).where(
                TicketFeedback.tenant_id == ctx.tenant_id,
                TicketFeedback.helpful.is_(False),
            )
        ).all()
    )
    neg_auto_fb = sum(1 for fb in fbs if fb.ticket_id in auto_ids)

    # Sentiment distribution & trajectory
    sevents = list(
        session.scalars(
            select(SentimentEvent).where(SentimentEvent.tenant_id == ctx.tenant_id)
        ).all()
    )
    sent_dist = {"NEGATIVE": 0, "NEUTRAL": 0, "POSITIVE": 0}
    intake_frust: dict[str, float] = {}
    post_frust: dict[str, float] = {}
    for ev in sevents:
        if ev.point == "INTAKE":
            if ev.sentiment in sent_dist:
                sent_dist[ev.sentiment] += 1
            intake_frust[ev.ticket_id] = ev.frustration
        elif ev.point == "POST_AUTOMATION":
            post_frust[ev.ticket_id] = ev.frustration

    deltas = [
        post_frust[tid] - intake_frust[tid]
        for tid in post_frust
        if tid in intake_frust
    ]

    # Cost per ticket from llm_calls
    llm_rows = list(
        session.scalars(select(LLMCall).where(LLMCall.tenant_id == ctx.tenant_id)).all()
    )
    total_cost = sum(r.cost_usd for r in llm_rows)

    all_durations = auto_durations + human_durations
    return {
        "raised": {"total": raised_total, "by_tier": by_tier},
        "auto_resolved": auto_resolved,
        "human_resolved": human_resolved,
        "open": {"total": sum(open_counts.values()), "by_state": open_counts},
        "escalated": {"total": len(escs), "by_reason": esc_reasons},
        "deflection_rate": round(auto_resolved / raised_total, 4) if raised_total else 0.0,
        "reopen_negative_feedback_rate": (
            round(neg_auto_fb / auto_resolved, 4) if auto_resolved else 0.0
        ),
        "mttr_seconds": {
            "overall": round(sum(all_durations) / len(all_durations), 2)
            if all_durations
            else 0.0,
            "auto": round(sum(auto_durations) / len(auto_durations), 2)
            if auto_durations
            else 0.0,
            "human": round(sum(human_durations) / len(human_durations), 2)
            if human_durations
            else 0.0,
        },
        "sla_compliance": {
            "rate": round(sla_compliant / sla_checked, 4) if sla_checked else 1.0,
            "breaches": sla_breaches,
        },
        "sentiment": {
            "distribution": sent_dist,
            "mean_trajectory_delta": round(sum(deltas) / len(deltas), 4) if deltas else 0.0,
        },
        "cost_per_ticket_usd": round(total_cost / raised_total, 6) if raised_total else 0.0,
        "total_cost_usd": round(total_cost, 6),
    }


def get_coverage_gaps(session: Session, ctx: TenantContext) -> list[dict[str, Any]]:
    set_rls_context(session, ctx.tenant_id)
    rows = list(
        session.scalars(
            select(CoverageGap)
            .where(CoverageGap.tenant_id == ctx.tenant_id)
            .order_by(CoverageGap.created_at.desc())
        ).all()
    )
    return [
        {
            "id": g.id,
            "ticket_id": g.ticket_id,
            "service_id": g.detected_service_id,
            "query": g.query_text_redacted,
            "reason": g.reason,
            "created_at": g.created_at.isoformat(),
        }
        for g in rows
    ]


def record_csv_export_audit(session: Session, ctx: TenantContext, count: int) -> None:
    session.add(
        AuditLog(
            tenant_id=ctx.tenant_id,
            actor_type=ctx.actor_type,
            actor_id=ctx.actor_id,
            action="tickets.exported_csv",
            target_type="ticket",
            details_json={"row_count": count},
        )
    )
    session.commit()
