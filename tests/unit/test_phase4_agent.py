from __future__ import annotations

import json
from typing import Any

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from backend.config import load_config
from backend.core.agent import ModerateAgentRunner, filter_logs
from backend.core.evidence import EvidenceVerifier
from backend.db.models import AgentRun, AgentStep, Base, Customer, Ticket
from backend.llm.client import GroqLLMClient


class _ScriptedAgentSDK:
    """Deterministic fake SDK for testing loop bounds, plateau, pause/resume, & verify gate."""

    def __init__(
        self, tool_steps: list[list[dict[str, Any]]], decisions: list[dict[str, Any]]
    ) -> None:
        self._tool_steps = list(tool_steps)
        self._decisions = list(decisions)

    @property
    def chat(self) -> Any:
        outer = self

        class _Completions:
            def create(self, **kwargs: Any) -> dict[str, Any]:
                if "tools" in kwargs:
                    tcs = outer._tool_steps.pop(0) if outer._tool_steps else []
                    return {
                        "choices": [{"message": {"content": None, "tool_calls": tcs}}],
                        "usage": {"prompt_tokens": 50, "completion_tokens": 20},
                    }
                sys_msg = kwargs["messages"][0]["content"]
                if "evidence verifier" in sys_msg:
                    raw = json.dumps(
                        {
                            "claims": [
                                {
                                    "claim_text": "Checkout service is degraded (0.42 error rate).",
                                    "evidence_quote": "degraded",
                                    "support_status": "supported",
                                    "confidence": "high",
                                }
                            ]
                        }
                    )
                else:
                    dec = outer._decisions.pop(0) if outer._decisions else {
                        "stage_next": "DIAGNOSE",
                        "action": "CONTINUE",
                        "focus": "Keep checking",
                        "hypothesis_id": "h1",
                        "hypothesis_text": "Check checkout-service",
                        "root_cause_id": "rc_bad_deploy_checkout_v2_14_3",
                        "remediation_draft": "Rollback checkout-service to v2.14.2.",
                        "confidence": 0.5,
                        "client_question": "",
                        "rationale": "Need more evidence.",
                    }
                    raw = json.dumps(dec)
                return {
                    "choices": [{"message": {"content": raw}}],
                    "usage": {"prompt_tokens": 60, "completion_tokens": 30},
                }

        return type("Chat", (), {"completions": _Completions()})()


def _tc(name: str, args: dict[str, Any], cid: str = "c1") -> dict[str, Any]:
    return {
        "id": cid,
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(args)},
    }


def test_deterministic_log_filter_chatter_and_cap() -> None:
    lines = [f"2026-11-26T10:00:{i:02d}Z INFO healthcheck_ok" for i in range(20)]
    lines.append("2026-11-26T10:01:00Z ERROR OutOfMemoryError heap exhausted")
    lines.extend([f"2026-11-26T10:02:{i:02d}Z INFO healthcheck_ok" for i in range(20)])

    filtered = filter_logs(lines, context_lines=2, max_log_lines=20)
    assert any("routine chatter lines omitted" in ln for ln in filtered)
    assert any("OutOfMemoryError" in ln for ln in filtered)
    assert len(filtered) <= 20


def test_bound_max_iterations_escalates() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    cfg.agent["max_iterations"] = 2

    sdk = _ScriptedAgentSDK(
        tool_steps=[
            [_tc("get_service_health", {"service": "checkout-service"})],
            [_tc("get_metrics", {"service": "checkout-service", "metric": "error_rate"})],
        ],
        decisions=[
            {
                "stage_next": "DIAGNOSE",
                "action": "CONTINUE",
                "focus": "Metrics",
                "hypothesis_id": "h1",
                "hypothesis_text": "Checkout failing",
                "root_cause_id": "rc_unknown",
                "remediation_draft": "Investigate",
                "confidence": 0.4,
                "client_question": "",
                "rationale": "Checking metrics",
            },
            {
                "stage_next": "VERIFY",
                "action": "CONTINUE",
                "focus": "Verify",
                "hypothesis_id": "h2",
                "hypothesis_text": "Bad deploy",
                "root_cause_id": "rc_bad_deploy_checkout_v2_14_3",
                "remediation_draft": "Rollback",
                "confidence": 0.6,
                "client_question": "",
                "rationale": "Checking logs",
            },
        ],
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    runner = ModerateAgentRunner(llm_client=client, config=cfg)
    res = runner.run(
        ticket_id="t_iter",
        subject="Checkout 500",
        body="Errors on checkout",
        scenario_id="bad_deploy_checkout",
    )
    assert res.status == "ESCALATED"
    assert res.end_reason == "BOUND_HIT_ITERATIONS"
    assert res.iteration == 2


def test_plateau_stops_early() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    cfg.agent["max_iterations"] = 4

    sdk = _ScriptedAgentSDK(
        tool_steps=[
            [_tc("get_service_health", {"service": "checkout-service"})],
            [],  # Iteration 2 adds no new valid observations and same hypothesis -> PLATEAU!
        ],
        decisions=[
            {
                "stage_next": "DIAGNOSE",
                "action": "CONTINUE",
                "focus": "Logs",
                "hypothesis_id": "h1",
                "hypothesis_text": "Checkout failing",
                "root_cause_id": "rc_unknown",
                "remediation_draft": "Investigate",
                "confidence": 0.4,
                "client_question": "",
                "rationale": "Iter 1",
            },
            {
                "stage_next": "DIAGNOSE",
                "action": "CONTINUE",
                "focus": "Logs",
                "hypothesis_id": "h1",
                "hypothesis_text": "Checkout failing",
                "root_cause_id": "rc_unknown",
                "remediation_draft": "Investigate",
                "confidence": 0.4,
                "client_question": "",
                "rationale": "Iter 2 no progress",
            },
        ],
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    runner = ModerateAgentRunner(llm_client=client, config=cfg)
    res = runner.run(
        ticket_id="t_plateau",
        subject="Checkout 500",
        body="Errors on checkout",
        scenario_id="bad_deploy_checkout",
    )
    assert res.status == "ESCALATED"
    assert res.end_reason == "PLATEAU"
    assert res.iteration == 2


def test_client_question_pause_and_db_checkpoint_resume() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"

    sdk = _ScriptedAgentSDK(
        tool_steps=[
            [_tc("ask_client", {"question": "Which region is failing?"})],
            [_tc("get_service_health", {"service": "checkout-service"})],
            [_tc("get_logs", {"service": "checkout-service"})],
            [_tc("get_service_health", {"service": "api-gateway"})],
        ],
        decisions=[
            # Iter 2 (DIAGNOSE)
            {
                "stage_next": "VERIFY",
                "action": "CONTINUE",
                "focus": "Check logs",
                "hypothesis_id": "h1",
                "hypothesis_text": "Bad deploy on checkout",
                "root_cause_id": "rc_bad_deploy_checkout_v2_14_3",
                "remediation_draft": "Rollback v2.14.3",
                "confidence": 0.85,
                "client_question": "",
                "rationale": "Check logs next.",
            },
            # Iter 3 (VERIFY -> RESOLVE)
            {
                "stage_next": "VERIFY",
                "action": "RESOLVE",
                "focus": "Confirmed",
                "hypothesis_id": "h1",
                "hypothesis_text": "Checkout service is degraded with 0.42 error rate.",
                "root_cause_id": "rc_bad_deploy_checkout_v2_14_3",
                "remediation_draft": "Rollback checkout-service from v2.14.3 to v2.14.2.",
                "confidence": 0.95,
                "client_question": "",
                "rationale": "Confirmed in telemetry.",
            },
        ],
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    verifier = EvidenceVerifier(llm_client=client, config=cfg)
    runner = ModerateAgentRunner(llm_client=client, verifier=verifier, config=cfg)

    db_engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(db_engine)
    with Session(db_engine) as session:
        session.add(Customer(id="c1", name="c1", sla_class="GOLD"))
        session.add(Ticket(id="t_resume", customer_id="c1", subject="Checkout 500", body="Errors"))
        session.commit()

        paused = runner.run(
            ticket_id="t_resume",
            subject="Checkout 500",
            body="Errors",
            scenario_id="bad_deploy_checkout",
            session=session,
        )
        assert paused.status == "AWAITING_CLIENT"
        assert len(paused.client_questions) == 1

        # Simulate resuming after pause/crash from DB checkpoint
        resumed = runner.resume(
            session=session,
            run_id=paused.run_id,
            client_answer="us-east-1",
        )
        assert resumed.status == "RESOLVED_AUTO_AGENT"
        assert resumed.client_questions[0]["answer"] == "us-east-1"

        run_row = session.get(AgentRun, paused.run_id)
        assert run_row is not None
        assert run_row.status == "RESOLVED_AUTO_AGENT"
        steps = session.scalars(select(AgentStep)).all()
        assert len(steps) >= 2


def test_agent_replay_dataset_gate() -> None:
    from eval.eval_agent import run_agent_eval

    metrics = run_agent_eval(limit_moderate=10, cache_mode="replay")
    assert metrics["root_cause_accuracy"] >= 0.70
