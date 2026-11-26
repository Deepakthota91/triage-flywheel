from __future__ import annotations

import json
from typing import Any

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from backend.config import find_repo_root, load_config
from backend.core.evidence import (
    EvidenceVerifier,
    SourceEvidenceInput,
    VerifiedClaim,
    can_auto_resolve,
    compute_quote_overlap,
    detect_telemetry_conflict,
    evaluate_claim,
)
from backend.db.models import Base, Claim, Customer, Ticket
from backend.llm.client import GroqLLMClient


def test_seeded_bad_quotes_all_caught_as_fabricated() -> None:
    root = find_repo_root()
    cases: list[dict[str, Any]] = json.loads(
        (root / "eval/datasets/bad_quote_cases.json").read_text(encoding="utf-8")
    )
    assert len(cases) >= 10
    caught = 0
    for case in cases:
        vc = evaluate_claim(
            claim_text=case["claim_text"],
            evidence_quote=case["claimed_quote"],
            support_status="supported",
            confidence="high",
            source_type="LOG",
            source_ref=case["case_id"],
            source_text=case["source_text"],
            min_overlap=0.60,
        )
        if vc.status == "FABRICATED_SUSPECT":
            caught += 1
    assert caught / len(cases) >= 0.95


def test_claim_labeling_verified_vs_unverified() -> None:
    src = "Pass the key in the X-API-Key header. Old keys remain active for a 24-hour grace period."
    vc_ok = evaluate_claim(
        claim_text="Old keys remain active for 24 hours.",
        evidence_quote="Old keys remain active for a 24-hour grace period.",
        support_status="supported",
        confidence="high",
        source_type="DOC",
        source_ref="doc_001",
        source_text=src,
    )
    assert vc_ok.status == "VERIFIED"
    assert vc_ok.overlap_ratio == 1.0

    vc_weak = evaluate_claim(
        claim_text="Keys might expire sooner.",
        evidence_quote="No direct evidence found",
        support_status="weak",
        confidence="low",
        source_type="DOC",
        source_ref="doc_001",
        source_text=src,
    )
    assert vc_weak.status == "UNVERIFIED"
    assert compute_quote_overlap("No direct evidence found", src) == 0.0


def test_can_auto_resolve_gate() -> None:
    v1 = VerifiedClaim(
        source_type="DOC",
        source_ref="doc_001",
        claim_text="Claim 1",
        evidence_quote="Claim 1",
        overlap_ratio=1.0,
        status="VERIFIED",
        confidence="high",
    )
    v2 = v1.model_copy(update={"status": "UNVERIFIED"})
    v3 = v1.model_copy(update={"status": "FABRICATED_SUSPECT"})

    assert can_auto_resolve([]) is False
    assert can_auto_resolve([v1]) is True
    assert can_auto_resolve([v1, v2]) is False
    assert can_auto_resolve([v1, v3]) is False


def test_no_cross_attribution_and_persist_claims() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"

    # Both sources return the exact same quote; second must be deduplicated (no cross-attribution)
    payload = json.dumps(
        {
            "claims": [
                {
                    "claim_text": "Pass the key in X-API-Key header.",
                    "evidence_quote": "Pass the key in the X-API-Key header.",
                    "support_status": "supported",
                    "confidence": "high",
                }
            ]
        }
    )

    class _FakeSDK:
        class _Completions:
            def create(self, **kwargs: Any) -> dict[str, Any]:
                return {
                    "choices": [{"message": {"content": payload}}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 10},
                }

        def __init__(self) -> None:
            self.chat = type("Chat", (), {"completions": self._Completions()})()

    verifier = EvidenceVerifier(
        llm_client=GroqLLMClient(config=cfg, sdk_client=_FakeSDK()),
        config=cfg,
    )
    sources = [
        SourceEvidenceInput(
            source_type="DOC",
            source_ref="doc_001",
            text="Pass the key in the X-API-Key header.",
        ),
        SourceEvidenceInput(
            source_type="DOC",
            source_ref="doc_002",
            text="Completely unrelated billing invoice text.",
        ),
    ]
    report = verifier.verify_sources("Use X-API-Key.", sources)
    assert len(report.claims) == 1
    assert report.claims[0].source_ref == "doc_001"
    assert report.all_verified is True

    db_engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(db_engine)
    with Session(db_engine) as session:
        session.add(Customer(id="c1", name="c1", sla_class="BRONZE"))
        session.add(Ticket(id="t1", customer_id="c1", subject="s", body="b"))
        session.flush()
        verifier.persist_claims(session, "t1", report.claims)
        saved = session.scalars(select(Claim)).all()
        assert len(saved) == 1
        assert saved[0].status == "VERIFIED"


def test_detect_telemetry_conflict() -> None:
    past = [
        VerifiedClaim(
            source_type="PAST_RESOLUTION",
            source_ref="res_1",
            claim_text="Issue was on redis-cache evictions.",
            evidence_quote="redis-cache evictions",
            overlap_ratio=1.0,
            status="VERIFIED",
            confidence="high",
        )
    ]
    live = [
        VerifiedClaim(
            source_type="LOG",
            source_ref="orders-db",
            claim_text="Live logs show orders-db disk full.",
            evidence_quote="orders-db disk full",
            overlap_ratio=1.0,
            status="VERIFIED",
            confidence="high",
        )
    ]
    conflict, note = detect_telemetry_conflict(past, live)
    assert conflict is True
    assert note is not None
    assert "live telemetry wins" in note.lower()
