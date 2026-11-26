from __future__ import annotations

import json
import time
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.config import load_config
from backend.core.agent.graph import AgentRunResult
from backend.core.hitl import (
    EscalationPacketBuilder,
    PacketValidationError,
    evaluate_context_preservation,
    validate_escalation_packet,
)
from backend.core.hitl.queue import enqueue_escalation
from backend.core.triage.schemas import TriageInput, TriageResult
from backend.db.models import Base, Customer, HandoffMetric, Ticket
from backend.llm.client import GroqLLMClient


def _sample_ticket(tid: str = "tkt_h1", sla: str = "GOLD") -> TriageInput:
    return TriageInput(
        id=tid,
        customer_id=f"cust_{sla.lower()}",
        subject="Checkout 500 error",
        body="Customers seeing 500 on /v1/checkout",
        channel="api",
        created_at="2026-11-26T10:00:00+00:00",
        sla_class=sla,  # type: ignore[arg-type]
    )


def _sample_triage(tid: str = "tkt_h1", sla: str = "GOLD") -> TriageResult:
    return TriageResult(
        ticket_id=tid,
        model="openai/gpt-oss-20b",
        intent="bad_deploy_checkout",
        urgency=4,
        sla_class=sla,  # type: ignore[arg-type]
        fault_type="SOFTWARE",
        sentiment="NEGATIVE",
        frustration=0.75,
        sentiment_backstop=-0.6,
        sentiment_disagreement=False,
        signals=["500", "checkout"],
        tier="MODERATE",
        confidence=0.85,
        rationale="Checkout regression.",
        repeat_frustrated=False,
        applied_overrides=[],
    )


def test_escalate_from_all_seven_stop_reasons_passes_validator() -> None:
    builder = EscalationPacketBuilder()
    reasons = [
        ("HARD_TIER", "HARD_TIER"),
        ("HARDWARE_OR_THIRD_PARTY", "HARDWARE_OR_THIRD_PARTY"),
        ("BOUND_HIT_ITERATIONS", "BOUND_HIT"),
        ("PLATEAU", "PLATEAU"),
        ("LOW_CONFIDENCE", "LOW_CONFIDENCE"),
        ("CUSTOMER_REQUESTED_HUMAN", "CUSTOMER_REQUESTED_HUMAN"),
        ("GROUNDING_FAIL", "GROUNDING_FAIL"),
    ]
    agent_res = AgentRunResult(
        run_id="run_1",
        ticket_id="tkt_h1",
        status="ESCALATED",
        end_reason="PLATEAU",
        iteration=2,
        tool_calls_count=3,
        token_spend=1200,
        root_cause_id="rc_bad_deploy_checkout_v2_14_3",
        remediation_draft="Rollback checkout-service to v2.14.2.",
        hypotheses=[{"id": "h1", "text": "Bad deploy v2.14.3", "stage": "DIAGNOSE"}],
        observations=[
            {
                "stage": "SCOPE",
                "tool": "get_service_health",
                "args": {"service": "checkout-service"},
            }
        ],
        client_questions=[{"question": "Which region?", "answer": "us-east-1"}],
    )
    for raw_r, expected_r in reasons:
        pkt = builder.build(
            ticket=_sample_ticket(),
            triage=_sample_triage(),
            stop_reason=raw_r,
            agent_result=agent_res,
        )
        assert pkt.stop_reason == expected_r
        assert "draft" in pkt.remediation_draft.disclaimer.lower()
        assert pkt.answered_client_questions == [
            {"question": "Which region?", "answer": "us-east-1"}
        ]


def test_validator_rejects_incomplete_packet() -> None:
    builder = EscalationPacketBuilder()
    pkt = builder.build(
        ticket=_sample_ticket(),
        triage=_sample_triage(),
        stop_reason="HARD_TIER",
    )
    bad_summary = pkt.model_copy(update={"incident_summary": " ".join(["word"] * 155)})
    with pytest.raises(PacketValidationError, match="150 words"):
        validate_escalation_packet(bad_summary)

    bad_draft = pkt.model_copy(
        update={
            "remediation_draft": pkt.remediation_draft.model_copy(
                update={"disclaimer": "APPROVED AUTO"}
            )
        }
    )
    with pytest.raises(PacketValidationError, match="DRAFT"):
        validate_escalation_packet(bad_draft)


def test_hitl_queue_sla_order_api_claim_resolve_and_no_reask() -> None:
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
        builder = EscalationPacketBuilder()
        with SessionLocal() as s:
            for tid, sla in [("t_bronze", "BRONZE"), ("t_plat", "PLATINUM")]:
                cid = f"cust_{sla.lower()}"
                s.add(Customer(id=cid, name=cid, sla_class=sla))
                s.add(Ticket(id=tid, customer_id=cid, subject="Outage", body="Broken"))
                s.flush()
                pkt = builder.build(
                    ticket=_sample_ticket(tid=tid, sla=sla),
                    triage=_sample_triage(tid=tid, sla=sla),
                    stop_reason="HARD_TIER",
                    agent_result=AgentRunResult(
                        run_id=f"r_{tid}",
                        ticket_id=tid,
                        status="ESCALATED",
                        iteration=1,
                        tool_calls_count=1,
                        token_spend=100,
                        client_questions=[
                            {"question": "Which region is affected?", "answer": "eu-west-1"}
                        ],
                    ),
                )
                t0 = time.perf_counter()
                enqueue_escalation(
                    session=s,
                    ticket_id=tid,
                    sla_class=sla,
                    packet=pkt,
                    transfer_seconds=time.perf_counter() - t0,
                    context_score=0.96,
                )

        client = TestClient(app)
        # Missing API key -> 401
        assert client.get("/escalations").status_code == 401

        headers = {"X-API-Key": "dev-triage-key"}
        # Alert-fatigue cap max_visible=1 -> PLATINUM first, lower_priority_count=1
        r_list = client.get("/escalations?max_visible=1", headers=headers)
        assert r_list.status_code == 200
        data = r_list.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["ticket_id"] == "t_plat"
        assert data["lower_priority_count"] == 1

        esc_id = data["items"][0]["id"]
        r_claim = client.post(
            f"/escalations/{esc_id}/claim",
            json={"engineer": "alice"},
            headers=headers,
        )
        assert r_claim.status_code == 200
        assert r_claim.json()["claimed_by"] == "alice"

        # Resolve while re-asking the exact answered question -> marks HandoffMetric.success=False
        r_res = client.post(
            f"/escalations/{esc_id}/resolve",
            json={
                "root_cause": "Bad deploy",
                "fix_steps": ["Rollback v2.14.3"],
                "category": "deploy",
                "human_reply": "Which region is affected?",
            },
            headers=headers,
        )
        assert r_res.status_code == 200
        with SessionLocal() as s:
            hm = s.scalars(
                select(HandoffMetric).where(HandoffMetric.escalation_id == esc_id)
            ).first()
            assert hm is not None
            assert hm.success is False
            assert hm.transfer_seconds < 15.0
    finally:
        app.dependency_overrides.clear()


def test_context_preservation_judge() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"

    class _FakeJudgeSDK:
        class _Completions:
            def create(self, **kwargs: Any) -> dict[str, Any]:
                return {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "score": 0.96,
                                        "missing_facts": [],
                                        "rationale": "All key facts preserved.",
                                    }
                                )
                            }
                        }
                    ],
                    "usage": {"prompt_tokens": 20, "completion_tokens": 15},
                }

        def __init__(self) -> None:
            self.chat = type("Chat", (), {"completions": self._Completions()})()

    builder = EscalationPacketBuilder()
    pkt = builder.build(
        ticket=_sample_ticket(),
        triage=_sample_triage(),
        stop_reason="PLATEAU",
    )
    client = GroqLLMClient(config=cfg, sdk_client=_FakeJudgeSDK())
    out = evaluate_context_preservation(
        llm_client=client,
        trace_facts={"symptoms": "500 on checkout", "sla": "GOLD"},
        packet=pkt,
    )
    assert out.score > 0.90
