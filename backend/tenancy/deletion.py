from __future__ import annotations

import hashlib
import time
import uuid
from collections import defaultdict, deque
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete
from sqlalchemy.orm import Session

from backend.db.models import (
    AgentRun,
    AgentStep,
    ApiKey,
    AuditLog,
    Claim,
    Cluster,
    CoverageGap,
    Customer,
    DocChunk,
    Document,
    DocumentVersion,
    Escalation,
    Experience,
    HandoffMetric,
    IncidentEdge,
    IncidentEntity,
    IngestJob,
    LLMCall,
    Notification,
    Resolution,
    Runbook,
    SentimentEvent,
    Service,
    Tenant,
    TenantConfig,
    Ticket,
    TicketFeedback,
    TriageDecision,
    UsageCounter,
    User,
    UserSession,
    WebhookDelivery,
    WebhookEndpoint,
)
from backend.ingestion.storage import LocalObjectStorage
from backend.tenancy.context import TenantContext, set_rls_context


class TenantRateLimiter:
    """In-memory per-tenant sliding-window rate limiter (60s window)."""

    def __init__(self, max_rpm: int = 60) -> None:
        self.max_rpm = max_rpm
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, tenant_id: str) -> tuple[bool, int]:
        now = time.monotonic()
        q = self._hits[tenant_id]
        cutoff = now - 60.0
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= self.max_rpm:
            retry_after = max(1, int(60.0 - (now - q[0])))
            return False, retry_after
        q.append(now)
        return True, 0


def delete_tenant_and_issue_receipt(
    *,
    session: Session,
    ctx: TenantContext,
    storage: LocalObjectStorage | None = None,
) -> dict[str, Any]:
    """Delete all tenant rows, vectors, and files, and return a signed deletion receipt."""
    set_rls_context(session, ctx.tenant_id)
    tid = ctx.tenant_id

    models_in_order: list[Any] = [
        TicketFeedback,
        Notification,
        WebhookDelivery,
        WebhookEndpoint,
        CoverageGap,
        IngestJob,
        DocumentVersion,
        DocChunk,
        Document,
        Service,
        Experience,
        Runbook,
        Cluster,
        HandoffMetric,
        Resolution,
        Escalation,
        IncidentEdge,
        IncidentEntity,
        AgentStep,
        AgentRun,
        Claim,
        SentimentEvent,
        TriageDecision,
        Ticket,
        Customer,
        LLMCall,
        UsageCounter,
        TenantConfig,
        ApiKey,
        UserSession,
        User,
    ]
    deleted_counts: dict[str, int] = {}
    for model in models_in_order:
        res = session.execute(delete(model).where(model.tenant_id == tid))
        deleted_counts[model.__tablename__] = int(getattr(res, "rowcount", 0) or 0)

    store = storage or LocalObjectStorage()
    store.delete_prefix(f"tenants/{tid}")

    tenant = session.get(Tenant, tid)
    if tenant is not None:
        tenant.status = "DELETED"

    deleted_at = datetime.now(UTC).isoformat()
    receipt_id = f"rcpt_{uuid.uuid4().hex[:12]}"
    receipt_hash = hashlib.sha256(f"{receipt_id}:{tid}:{deleted_at}".encode()).hexdigest()
    session.add(
        AuditLog(
            tenant_id=tid,
            actor_type=ctx.actor_type,
            actor_id=ctx.actor_id,
            action="tenant.deleted",
            target_type="tenant",
            target_id=tid,
            details_json={"receipt_id": receipt_id, "receipt_hash": receipt_hash},
        )
    )
    session.commit()
    return {
        "receipt_id": receipt_id,
        "tenant_id": tid,
        "status": "DELETED",
        "deleted_at": deleted_at,
        "receipt_hash": receipt_hash,
        "deleted_rows": sum(deleted_counts.values()),
    }
