from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.db.models import (
    AgentRun,
    AgentStep,
    Base,
    Claim,
    Cluster,
    Customer,
    Resolution,
    Runbook,
    Ticket,
)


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


def test_section9_tickets_sse_metrics_and_eval_endpoints() -> None:
    SessionLocal = _setup_sqlite()
    headers = {"X-API-Key": "dev-triage-key"}
    try:
        with SessionLocal() as s:
            s.add(Customer(id="cust_1", name="Cust 1", sla_class="GOLD"))
            s.add(
                Ticket(
                    id="tkt_sse_1",
                    customer_id="cust_1",
                    subject="Checkout 500s",
                    body="Errors on checkout",
                    status="RESOLVED",
                    tier="MODERATE",
                    resolution_source="AUTO_AGENT",
                )
            )
            s.add(
                AgentRun(
                    id="run_sse_1",
                    ticket_id="tkt_sse_1",
                    status="RESOLVED_AUTO_AGENT",
                    iteration=2,
                    state_json={},
                    token_spend=420,
                    end_reason="VERIFIED_RESOLUTION",
                )
            )
            s.add(
                AgentStep(
                    run_id="run_sse_1",
                    idx=1,
                    node="EVAL:SCOPE",
                    input_json={"iteration": 1},
                    output_json={"action": "CONTINUE", "stage_next": "DIAGNOSE"},
                    latency_ms=120,
                )
            )
            s.add(
                Claim(
                    ticket_id="tkt_sse_1",
                    run_id="run_sse_1",
                    source_type="LOG",
                    source_ref="checkout-service",
                    claim_text="NullPointerException in TaxCalculator",
                    evidence_quote="NullPointerException",
                    overlap_ratio=1.0,
                    status="VERIFIED",
                    confidence="high",
                )
            )
            s.add(
                Resolution(
                    id="res_1",
                    ticket_id="tkt_sse_1",
                    root_cause="Bad deploy",
                    fix_steps=["Rollback"],
                    category="deploy",
                    effect_label="EFFECTIVE",
                )
            )
            s.add(Cluster(id="clu_1", centroid=[0.1], member_ids=["res_1"]))
            s.add(
                Runbook(
                    id="rb_1",
                    title="Rollback Checkout",
                    trigger_signature="checkout 500",
                    steps_json=["Rollback"],
                    status="APPROVED",
                )
            )
            s.commit()

        client = TestClient(app)

        # GET /tickets & GET /tickets/{id}
        r_list = client.get("/tickets", headers=headers)
        assert r_list.status_code == 200
        assert len(r_list.json()["items"]) == 1

        r_det = client.get("/tickets/tkt_sse_1", headers=headers)
        assert r_det.status_code == 200
        det = r_det.json()
        assert det["tier"] == "MODERATE"
        assert len(det["agent_steps"]) == 1
        assert len(det["claims"]) == 1

        # GET /tickets/{id}/events (SSE stream)
        r_sse = client.get("/tickets/tkt_sse_1/events", headers=headers)
        assert r_sse.status_code == 200
        assert "event: status" in r_sse.text
        assert "event: step" in r_sse.text
        assert "EVAL:SCOPE" in r_sse.text

        # GET /metrics/summary & /metrics/flywheel
        r_sum = client.get("/metrics/summary", headers=headers)
        assert r_sum.status_code == 200
        assert r_sum.json()["total_tickets"] == 1
        assert r_sum.json()["deflection_rate"] == 1.0

        r_fw = client.get("/metrics/flywheel", headers=headers)
        assert r_fw.status_code == 200
        assert r_fw.json()["approved_runbooks"] == 1
        assert r_fw.json()["knowledge_transfer_rate"] == 1.0

        # POST /admin/eval/run
        r_eval = client.post("/admin/eval/run?system=baseline", headers=headers)
        assert r_eval.status_code == 200
        assert r_eval.json()["system"] == "baseline"
    finally:
        app.dependency_overrides.clear()
