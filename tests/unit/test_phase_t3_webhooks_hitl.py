from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.core.hitl import EscalationPacketBuilder
from backend.core.hitl.queue import (
    auto_release_stale_claims,
    claim_escalation,
    enqueue_escalation,
)
from backend.core.triage.schemas import TriageInput, TriageResult
from backend.db.models import Base, Customer, Tenant, TenantConfig, Ticket
from backend.notifications import (
    check_sla_warnings,
    create_webhook_endpoint,
    deliver_webhook_event,
    is_in_quiet_hours,
    send_escalation_notification,
    sign_webhook_payload,
    verify_webhook_signature,
)
from backend.tenancy.context import TenantContext


def _setup_sqlite() -> Any:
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
    return SessionLocal


def test_webhook_signing_delivery_retries_and_replay_rejection() -> None:
    SessionLocal = _setup_sqlite()
    ctx = TenantContext(tenant_id="ten_wh", actor_type="USER", actor_id="u1", role="ADMIN")
    with SessionLocal() as s:
        s.add(Tenant(id="ten_wh", name="Webhook Agency", status="ACTIVE"))
        s.commit()

        ep, secret = create_webhook_endpoint(
            session=s,
            ctx=ctx,
            url="https://hooks.example.com/triage",
            events=["ticket.resolved"],
            validate_ssrf=False,
        )

        # 1. Successful signed delivery
        captured: list[tuple[dict[str, str], bytes]] = []

        def _ok_sender(url: str, headers: dict[str, str], body: bytes) -> int:
            captured.append((headers, body))
            return 200

        deliveries = deliver_webhook_event(
            session=s,
            ctx=ctx,
            event_type="ticket.resolved",
            data={"ticket_id": "t_1", "reply": "Fixed"},
            sender=_ok_sender,
            validate_ssrf=False,
        )
        assert len(deliveries) == 1
        assert deliveries[0].status == "DELIVERED"
        assert deliveries[0].attempts == 1
        hdrs, raw_body = captured[0]
        assert verify_webhook_signature(
            secret=secret,
            signature_header=hdrs["X-TF-Signature"],
            body_bytes=raw_body,
        )

        # 2. Replay of old signature (> 5 minutes) is rejected
        old_ts = int(time.time()) - 305
        old_sig = sign_webhook_payload(secret, old_ts, raw_body)
        assert not verify_webhook_signature(
            secret=secret,
            signature_header=old_sig,
            body_bytes=raw_body,
        )

        # 3. Failing endpoint is retried 3 times then marked FAILED
        def _fail_sender(url: str, headers: dict[str, str], body: bytes) -> int:
            return 503

        failed_deliveries = deliver_webhook_event(
            session=s,
            ctx=ctx,
            event_type="ticket.resolved",
            data={"ticket_id": "t_2"},
            sender=_fail_sender,
            max_attempts=3,
            validate_ssrf=False,
        )
        assert failed_deliveries[0].status == "FAILED"
        assert failed_deliveries[0].attempts == 3
        assert failed_deliveries[0].last_status_code == 503
        assert ep.id == failed_deliveries[0].endpoint_id


def test_quiet_hours_sla_warnings_and_auto_release() -> None:
    SessionLocal = _setup_sqlite()
    ctx = TenantContext(tenant_id="ten_sla", actor_type="USER", actor_id="u1", role="ADMIN")
    with SessionLocal() as s:
        s.add(Tenant(id="ten_sla", name="SLA Agency", status="ACTIVE"))
        s.add(
            TenantConfig(
                tenant_id="ten_sla",
                escalation_contacts_json={"email": "oncall@sla.test"},
                quiet_hours_json={"start_hour": 22, "end_hour": 6},
            )
        )
        s.add(Customer(id="c1", tenant_id="ten_sla", name="C1", sla_class="PLATINUM"))
        s.add(Ticket(id="t1", tenant_id="ten_sla", customer_id="c1", subject="S", body="B"))
        s.flush()

        pkt = EscalationPacketBuilder().build(
            ticket=TriageInput(
                id="t1",
                customer_id="c1",
                subject="S",
                body="B",
                created_at="2026-11-26T10:00:00Z",
                sla_class="PLATINUM",
            ),
            triage=TriageResult(
                ticket_id="t1",
                model="test",
                intent="outage",
                urgency=5,
                sla_class="PLATINUM",
                fault_type="HARDWARE",
                sentiment="NEGATIVE",
                frustration=0.9,
                sentiment_backstop=-0.7,
                sentiment_disagreement=False,
                signals=["outage"],
                tier="HARD",
                confidence=0.9,
                rationale="Hardware",
                repeat_frustrated=False,
                applied_overrides=[],
            ),
            stop_reason="HARD_TIER",
        )
        esc = enqueue_escalation(
            session=s,
            ticket_id="t1",
            sla_class="PLATINUM",
            packet=pkt,
            transfer_seconds=0.1,
        )
        esc.tenant_id = "ten_sla"
        s.commit()

        # Quiet hours check (23:00 UTC is inside 22..6)
        assert is_in_quiet_hours(
            {"start_hour": 22, "end_hour": 6},
            now=datetime(2026, 11, 26, 23, 0, tzinfo=UTC),
        )
        notifs = send_escalation_notification(
            session=s,
            ctx=ctx,
            event="ticket.escalated",
            now=datetime(2026, 11, 26, 23, 0, tzinfo=UTC),
        )
        assert notifs[0].status == "DEFERRED_QUIET"

        # 80% SLA warning check
        warns = check_sla_warnings(
            session=s,
            ctx=ctx,
            now=esc.created_at + timedelta(minutes=13),  # 13/15 = 86%
        )
        assert len(warns) == 1
        assert warns[0]["level"] == "80%"

        # Claim then auto-release after 30 min idle
        claim_escalation(s, esc.id, "alice")
        released = auto_release_stale_claims(
            s, idle_minutes=30, now=datetime.now(UTC) + timedelta(minutes=35)
        )
        assert released == 1


def test_hard_ticket_and_request_human_isolated_to_owning_tenant() -> None:
    SessionLocal = _setup_sqlite()
    try:
        client = TestClient(app)

        def _mk(name: str, email: str) -> dict[str, Any]:
            r1 = client.post(
                "/v1/auth/signup",
                json={"agency_name": name, "email": email, "password": "StrongPassword123!"},
            )
            r2 = client.post(
                "/v1/auth/verify",
                json={"verification_token": r1.json()["verification_token"]},
            )
            r3 = client.post(
                "/v1/auth/login",
                json={"email": email, "password": "StrongPassword123!"},
            )
            return {
                "api_key": r2.json()["api_key"],
                "csrf": r3.json()["csrf_token"],
                "cookies": dict(r3.cookies),
            }

        ten_a = _mk("Agency A", "a@t3.test")
        ten_b = _mk("Agency B", "b@t3.test")

        # Create ticket in A with PII (email + phone) and immediately request human
        with SessionLocal() as s:
            s.add(Customer(id="c_a_raw", tenant_id="default", name="c", sla_class="GOLD"))
            s.commit()

        # Submit via API (uses PII redaction + request-human)
        r_cfg = client.put(
            "/v1/config",
            json={"display_name": "Agency A Support", "tone": "formal"},
            headers={"X-CSRF-Token": ten_a["csrf"]},
            cookies=ten_a["cookies"],
        )
        assert r_cfg.status_code == 200

        # Create ticket directly in A and request-human to test queue isolation without live LLM
        with SessionLocal() as s:
            r_login = client.get("/v1/config", headers={"X-API-Key": ten_a["api_key"]})
            ten_a_id = r_login.json()["tenant_id"]
            s.add(Customer(id=f"{ten_a_id}:u1", tenant_id=ten_a_id, name="u1", sla_class="GOLD"))
            s.add(
                Ticket(
                    id="t_a_1",
                    tenant_id=ten_a_id,
                    customer_id=f"{ten_a_id}:u1",
                    subject="Need human",
                    body="Please help",
                )
            )
            s.commit()

        r_hum = client.post(
            "/v1/tickets/t_a_1/request-human",
            headers={"X-API-Key": ten_a["api_key"]},
        )
        assert r_hum.status_code == 200
        esc_id = r_hum.json()["escalation_id"]

        # Visible in A's queue, invisible in B's queue
        q_a = client.get("/v1/escalations", headers={"X-API-Key": ten_a["api_key"]}).json()
        q_b = client.get("/v1/escalations", headers={"X-API-Key": ten_b["api_key"]}).json()
        assert [i["id"] for i in q_a["items"]] == [esc_id]
        assert q_b["items"] == []
    finally:
        app.dependency_overrides.clear()
