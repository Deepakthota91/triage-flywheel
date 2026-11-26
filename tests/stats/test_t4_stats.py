from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.db.models import (
    AuditLog,
    Base,
    Customer,
    Escalation,
    LLMCall,
    SentimentEvent,
    Tenant,
    Ticket,
    TicketFeedback,
)
from backend.stats import compute_overview_stats
from backend.tenancy.context import TenantContext


def test_overview_stats_match_ground_truth_and_isolate_tenants() -> None:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def _override_db() -> Any:
        with SessionLocal() as s:
            yield s

    app.dependency_overrides[get_db] = _override_db
    try:
        base_t = datetime(2026, 11, 26, 10, 0, 0, tzinfo=UTC)
        with SessionLocal() as s:
            s.add(Tenant(id="ten_a", name="Agency A", status="ACTIVE"))
            s.add(Tenant(id="ten_b", name="Agency B", status="ACTIVE"))
            s.add(Customer(id="ca", tenant_id="ten_a", name="CA", sla_class="GOLD"))
            s.add(Customer(id="cb", tenant_id="ten_b", name="CB", sla_class="GOLD"))

            # Tenant A: 4 tickets: 2 AUTO_RAG (1 negative feedback), 1 HUMAN resolved, 1 OPEN
            s.add(
                Ticket(
                    id="ta1",
                    tenant_id="ten_a",
                    customer_id="ca",
                    subject="Low 1",
                    body="B",
                    status="RESOLVED",
                    tier="LOW",
                    resolution_source="AUTO_RAG",
                    created_at=base_t,
                    resolved_at=base_t + timedelta(seconds=10),
                )
            )
            s.add(
                Ticket(
                    id="ta2",
                    tenant_id="ten_a",
                    customer_id="ca",
                    subject="Low 2",
                    body="B",
                    status="RESOLVED",
                    tier="LOW",
                    resolution_source="AUTO_RAG",
                    created_at=base_t,
                    resolved_at=base_t + timedelta(seconds=20),
                )
            )
            s.add(
                Ticket(
                    id="ta3",
                    tenant_id="ten_a",
                    customer_id="ca",
                    subject="Hard 1",
                    body="B",
                    status="RESOLVED",
                    tier="HARD",
                    resolution_source="HUMAN",
                    created_at=base_t,
                    resolved_at=base_t + timedelta(seconds=60),
                )
            )
            s.add(
                Ticket(
                    id="ta4",
                    tenant_id="ten_a",
                    customer_id="ca",
                    subject="Mod Open",
                    body="B",
                    status="AWAITING_CLIENT",
                    tier="MODERATE",
                    created_at=base_t,
                )
            )
            s.add(
                Escalation(
                    id="ea3",
                    tenant_id="ten_a",
                    ticket_id="ta3",
                    reason="HARD_TIER",
                    packet_json={},
                    status="RESOLVED",
                    sla_deadline=base_t + timedelta(minutes=60),
                    created_at=base_t,
                )
            )
            s.add(
                TicketFeedback(
                    id="fba1",
                    tenant_id="ten_a",
                    ticket_id="ta2",
                    helpful=False,
                    comment="Wrong",
                )
            )
            s.add(
                SentimentEvent(
                    id=1,
                    tenant_id="ten_a",
                    ticket_id="ta1",
                    point="INTAKE",
                    sentiment="NEUTRAL",
                    frustration=0.3,
                )
            )
            s.add(
                SentimentEvent(
                    id=2,
                    tenant_id="ten_a",
                    ticket_id="ta1",
                    point="POST_AUTOMATION",
                    sentiment="POSITIVE",
                    frustration=0.1,
                )
            )
            s.add(
                LLMCall(
                    tenant_id="ten_a",
                    component="triage",
                    model="openai/gpt-oss-20b",
                    prompt_hash="abc",
                    prompt_tokens=100,
                    completion_tokens=50,
                    latency_ms=120,
                    cost_usd=0.004,
                )
            )

            # Tenant B noise (must never leak into A's stats)
            s.add(
                Ticket(
                    id="tb1",
                    tenant_id="ten_b",
                    customer_id="cb",
                    subject="B Secret",
                    body="B",
                    status="RESOLVED",
                    tier="LOW",
                    resolution_source="AUTO_RAG",
                    created_at=base_t,
                    resolved_at=base_t + timedelta(seconds=5),
                )
            )
            s.add(
                LLMCall(
                    tenant_id="ten_b",
                    component="triage",
                    model="openai/gpt-oss-20b",
                    prompt_hash="def",
                    cost_usd=99.0,
                )
            )
            s.commit()

            ctx_a = TenantContext(
                tenant_id="ten_a", actor_type="USER", actor_id="ua", role="VIEWER"
            )
            stats = compute_overview_stats(session=s, ctx=ctx_a)

            assert stats["raised"]["total"] == 4
            assert stats["raised"]["by_tier"] == {
                "LOW": 2,
                "MODERATE": 1,
                "HARD": 1,
                "UNASSIGNED": 0,
            }
            assert stats["auto_resolved"] == 2
            assert stats["human_resolved"] == 1
            assert stats["open"]["total"] == 1
            assert stats["open"]["by_state"]["WAITING_CLIENT"] == 1
            assert stats["deflection_rate"] == 0.5
            assert stats["reopen_negative_feedback_rate"] == 0.5
            assert stats["mttr_seconds"]["auto"] == 15.0
            assert stats["mttr_seconds"]["human"] == 60.0
            assert stats["mttr_seconds"]["overall"] == 30.0
            assert stats["sla_compliance"]["rate"] == 1.0
            assert stats["sentiment"]["mean_trajectory_delta"] == -0.2
            assert stats["cost_per_ticket_usd"] == 0.001

        # CSV export endpoint + audit log check
        client = TestClient(app)
        r1 = client.post(
            "/v1/auth/signup",
            json={
                "agency_name": "Export Co",
                "email": "exp@co.test",
                "password": "StrongPassword123!",
            },
        )
        r2 = client.post(
            "/v1/auth/verify",
            json={"verification_token": r1.json()["verification_token"]},
        )
        api_key = r2.json()["api_key"]
        ten_id = r2.json()["tenant_id"]
        r_csv = client.get("/v1/tickets/export.csv", headers={"X-API-Key": api_key})
        assert r_csv.status_code == 200
        assert "id,subject,status,tier,resolution_source,created_at" in r_csv.text
        with SessionLocal() as s:
            audits = s.scalars(
                select(AuditLog).where(
                    AuditLog.tenant_id == ten_id,
                    AuditLog.action == "tickets.exported_csv",
                )
            ).all()
            assert len(audits) == 1
    finally:
        app.dependency_overrides.clear()
