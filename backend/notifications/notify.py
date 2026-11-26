from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.db.models import Escalation, Notification, TenantConfig
from backend.tenancy.context import TenantContext, set_rls_context


def is_in_quiet_hours(quiet_hours: dict[str, int], now: datetime | None = None) -> bool:
    start_h = quiet_hours.get("start_hour")
    end_h = quiet_hours.get("end_hour")
    if start_h is None or end_h is None:
        return False
    h = (now or datetime.now(UTC)).hour
    if start_h <= end_h:
        return start_h <= h < end_h
    return h >= start_h or h < end_h


def send_escalation_notification(
    *,
    session: Session,
    ctx: TenantContext,
    event: str,
    now: datetime | None = None,
) -> list[Notification]:
    set_rls_context(session, ctx.tenant_id)
    cfg = session.get(TenantConfig, ctx.tenant_id)
    contacts = cfg.escalation_contacts_json if cfg else {}
    quiet = cfg.quiet_hours_json if cfg else {}
    in_quiet = is_in_quiet_hours(quiet, now=now)

    created: list[Notification] = []
    for channel, target_key in [("EMAIL", "email"), ("SLACK", "slack_webhook")]:
        target = str(contacts.get(target_key, "")).strip()
        if not target:
            continue
        status = "DEFERRED_QUIET" if in_quiet else "SENT"
        row = Notification(
            id=f"ntf_{uuid.uuid4().hex[:12]}",
            tenant_id=ctx.tenant_id,
            channel=channel,
            target=target,
            event=event,
            status=status,
            sent_at=None if in_quiet else (now or datetime.now(UTC)),
        )
        session.add(row)
        created.append(row)
    if created:
        session.commit()
    return created


def check_sla_warnings(
    *,
    session: Session,
    ctx: TenantContext,
    now: datetime | None = None,
) -> list[dict[str, str]]:
    """Detect escalations at >= 80% or 100% of SLA deadline."""
    set_rls_context(session, ctx.tenant_id)
    raw_now = now or datetime.now(UTC)
    ref_now = raw_now.replace(tzinfo=UTC) if raw_now.tzinfo is None else raw_now
    open_escs = list(
        session.scalars(
            select(Escalation).where(
                Escalation.tenant_id == ctx.tenant_id,
                Escalation.status.in_(["OPEN", "CLAIMED"]),
            )
        ).all()
    )
    warnings: list[dict[str, str]] = []
    for esc in open_escs:
        created = (
            esc.created_at.replace(tzinfo=UTC)
            if esc.created_at.tzinfo is None
            else esc.created_at
        )
        deadline = (
            esc.sla_deadline.replace(tzinfo=UTC)
            if esc.sla_deadline.tzinfo is None
            else esc.sla_deadline
        )
        total = max(1.0, (deadline - created).total_seconds())
        elapsed = (ref_now - created).total_seconds()
        ratio = elapsed / total
        if ratio >= 1.0:
            warnings.append({"escalation_id": esc.id, "ticket_id": esc.ticket_id, "level": "100%"})
        elif ratio >= 0.8:
            warnings.append({"escalation_id": esc.id, "ticket_id": esc.ticket_id, "level": "80%"})
    return warnings
