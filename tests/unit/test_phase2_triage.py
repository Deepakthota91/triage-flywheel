from __future__ import annotations

import json
from typing import Any

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from backend.config import load_config
from backend.core.triage import (
    TriageEngine,
    TriageInput,
    TriageLLMOutput,
    apply_routing_overrides,
    compute_vader_compound,
    reconcile_sentiment,
)
from backend.db.models import Base, SentimentEvent, Ticket, TriageDecision
from backend.llm.client import GroqLLMClient


def _base_ticket(**kwargs: Any) -> TriageInput:
    defaults: dict[str, Any] = {
        "id": "tkt_test_1",
        "customer_id": "cust_001",
        "subject": "Question",
        "body": "How do I rotate my API key?",
        "channel": "web",
        "created_at": "2026-11-26T10:00:00+00:00",
        "sla_class": "BRONZE",
        "is_repeat_contact": False,
    }
    defaults.update(kwargs)
    return TriageInput(**defaults)


def _base_llm_out(**kwargs: Any) -> TriageLLMOutput:
    defaults: dict[str, Any] = {
        "intent": "api_key_rotation",
        "urgency": 2,
        "sla_class": "BRONZE",
        "fault_type": "UNKNOWN",
        "sentiment": "NEUTRAL",
        "frustration": 0.1,
        "signals": [],
        "tier": "LOW",
        "confidence": 0.9,
        "rationale": "Simple doc question.",
    }
    defaults.update(kwargs)
    return TriageLLMOutput(**defaults)


def test_override_platinum_high_urgency_floor() -> None:
    cfg = load_config()
    ticket = _base_ticket(sla_class="PLATINUM")
    out = _base_llm_out(tier="LOW", urgency=4, sla_class="PLATINUM")
    tier, _, applied = apply_routing_overrides(out, ticket, "NEUTRAL", cfg)
    assert tier == "MODERATE"
    assert "platinum_high_urgency_floor" in applied


def test_override_critical_keywords_force_hard() -> None:
    cfg = load_config()
    ticket = _base_ticket(subject="Production outage and data loss", body="All writes failing")
    out = _base_llm_out(tier="MODERATE")
    tier, _, applied = apply_routing_overrides(out, ticket, "NEGATIVE", cfg)
    assert tier == "HARD"
    assert "critical_keyword_hard" in applied


def test_override_hardware_and_third_party_force_hard() -> None:
    cfg = load_config()
    for ftype in ("HARDWARE", "THIRD_PARTY"):
        ticket = _base_ticket()
        out = _base_llm_out(tier="MODERATE", fault_type=ftype)
        tier, _, applied = apply_routing_overrides(out, ticket, "NEUTRAL", cfg)
        assert tier == "HARD"
        assert "hardware_or_third_party_hard" in applied


def test_override_low_confidence_bump() -> None:
    cfg = load_config()
    ticket = _base_ticket()
    out = _base_llm_out(tier="LOW", confidence=0.55)
    tier, _, applied = apply_routing_overrides(out, ticket, "NEUTRAL", cfg)
    assert tier == "MODERATE"
    assert "low_confidence_bump" in applied


def test_override_frustration_bump_gold_platinum_only() -> None:
    cfg = load_config()
    # BRONZE does NOT bump on frustration alone
    t_bronze = _base_ticket(sla_class="BRONZE")
    out_bronze = _base_llm_out(tier="LOW", frustration=0.85, sla_class="BRONZE")
    tier_b, _, applied_b = apply_routing_overrides(out_bronze, t_bronze, "NEGATIVE", cfg)
    assert tier_b == "LOW"
    assert "gold_platinum_frustration_bump" not in applied_b

    # GOLD bumps LOW -> MODERATE
    t_gold = _base_ticket(sla_class="GOLD")
    out_gold = _base_llm_out(tier="LOW", frustration=0.85, sla_class="GOLD")
    tier_g, _, applied_g = apply_routing_overrides(out_gold, t_gold, "NEGATIVE", cfg)
    assert tier_g == "MODERATE"
    assert "gold_platinum_frustration_bump" in applied_g


def test_sentiment_never_lowers_tier() -> None:
    cfg = load_config()
    ticket = _base_ticket(sla_class="PLATINUM")
    out = _base_llm_out(tier="HARD", sentiment="POSITIVE", frustration=0.0, sla_class="PLATINUM")
    tier, _, _ = apply_routing_overrides(out, ticket, "POSITIVE", cfg)
    assert tier == "HARD"


def test_override_repeat_contact_negative_sets_flag_and_bumps() -> None:
    cfg = load_config()
    ticket = _base_ticket(is_repeat_contact=True)
    out = _base_llm_out(tier="MODERATE", sentiment="NEGATIVE", frustration=0.75)
    tier, repeat_flag, applied = apply_routing_overrides(out, ticket, "NEGATIVE", cfg)
    assert tier == "HARD"
    assert repeat_flag is True
    assert "repeat_frustrated_bump" in applied


def test_vader_backstop_disagreement_and_never_positive() -> None:
    angry = "This is completely terrible, horrible, unacceptable garbage and broken!"
    compound = compute_vader_compound(angry)
    assert compound <= -0.6

    label, disagree = reconcile_sentiment("NEUTRAL", compound, -0.6)
    assert label == "NEGATIVE"
    assert disagree is True

    # VADER positive never overrides LLM NEGATIVE
    happy = "Thank you so much, wonderful job!"
    happy_compound = compute_vader_compound(happy)
    assert happy_compound > 0.5
    label2, disagree2 = reconcile_sentiment("NEGATIVE", happy_compound, -0.6)
    assert label2 == "NEGATIVE"
    assert disagree2 is False


class _MalformedSDK:
    class _Completions:
        def create(self, **kwargs: Any) -> dict[str, Any]:
            return {
                "choices": [{"message": {"content": "not valid json"}}],
                "usage": {"prompt_tokens": 5, "completion_tokens": 2},
            }

    def __init__(self) -> None:
        self.chat = type("Chat", (), {"completions": self._Completions()})()


class _ValidSDK:
    def __init__(self, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload)

        class _Completions:
            def create(self, **kwargs: Any) -> dict[str, Any]:
                return {
                    "choices": [{"message": {"content": raw}}],
                    "usage": {"prompt_tokens": 12, "completion_tokens": 20},
                }

        self.chat = type("Chat", (), {"completions": _Completions()})()


def test_malformed_model_output_fails_safe_to_hard() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    cfg.llm.backoff_base_seconds = 0.0
    client = GroqLLMClient(config=cfg, sdk_client=_MalformedSDK())
    engine = TriageEngine(llm_client=client, config=cfg)

    res = engine.classify(_base_ticket())
    assert res.tier == "HARD"
    assert "MALFORMED_MODEL_OUTPUT_FAILSAFE" in res.rationale


def test_triage_persist_writes_ticket_decision_and_sentiment_event() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    payload = _base_llm_out().model_dump()
    client = GroqLLMClient(config=cfg, sdk_client=_ValidSDK(payload))
    engine = TriageEngine(llm_client=client, config=cfg)

    ticket = _base_ticket()
    res = engine.classify(ticket)

    db_engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(db_engine)
    with Session(db_engine) as session:
        engine.persist(session, ticket, res)
        saved_ticket = session.get(Ticket, ticket.id)
        assert saved_ticket is not None
        assert saved_ticket.tier == "LOW"
        decisions = session.scalars(select(TriageDecision)).all()
        assert len(decisions) == 1
        events = session.scalars(select(SentimentEvent)).all()
        assert len(events) == 1
        assert events[0].point == "INTAKE"


def test_triage_replay_dataset_gate() -> None:
    from eval.eval_triage import run_triage_eval

    metrics = run_triage_eval(limit=30, cache_mode="replay")
    assert metrics["routing_accuracy"] >= 0.85
    assert metrics["sentiment_accuracy"] >= 0.85
