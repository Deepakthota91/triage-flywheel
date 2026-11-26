from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.config import find_repo_root, load_config
from backend.core.evidence import EvidenceVerifier
from backend.core.flywheel import (
    approve_runbook,
    cluster_effective_resolutions,
    draft_runbook_for_cluster,
    index_approved_runbooks,
    merge_experience_label,
    record_resolution_and_experience,
    retrieve_stage_experience,
)
from backend.core.rag import HybridRetriever, LowTierRagEngine
from backend.db.models import Base, Customer, Experience, Resolution, Runbook, Ticket
from backend.llm.client import GroqLLMClient


def _make_db() -> Any:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)


def test_flywheel_e2e_cluster_draft_approve_and_tier_drop() -> None:
    SessionLocal = _make_db()
    root = find_repo_root()
    retriever = HybridRetriever()
    retriever.load_from_json(root / "eval/datasets/docs.json")

    def _override_db() -> Any:
        with SessionLocal() as s:
            yield s

    app.dependency_overrides[get_db] = _override_db
    try:
        with SessionLocal() as s:
            s.add(Customer(id="c1", name="Acme", sla_class="GOLD"))
            for i in range(3):
                tid = f"t_redis_{i}"
                rid = f"res_redis_{i}"
                s.add(
                    Ticket(
                        id=tid,
                        customer_id="c1",
                        subject="Redis maxmemory eviction storm",
                        body="Session drops due to Redis allkeys-lru eviction storm",
                    )
                )
                s.add(
                    Resolution(
                        id=rid,
                        ticket_id=tid,
                        root_cause="Redis maxmemory reached causing session evictions",
                        fix_steps=[
                            "Increase redis-cache maxmemory to 4GB and set volatile-lru policy."
                        ],
                        category="redis_eviction_storm",
                        author="engineer",
                    )
                )
                s.flush()
                exp = record_resolution_and_experience(
                    session=s,
                    resolution_id=rid,
                    services=["redis-cache"],
                    stage="DIAGNOSE",
                    scenario_id=None,  # healthy probe -> EFFECTIVE
                    split="TRAIN",
                )
                assert exp is not None
                assert exp.label == "EFFECTIVE"

            clusters = cluster_effective_resolutions(session=s, min_cluster_size=3)
            assert len(clusters) == 1
            rb = draft_runbook_for_cluster(session=s, cluster=clusters[0])
            assert rb is not None
            assert rb.status == "DRAFT"

        client = TestClient(app)
        headers = {"X-API-Key": "dev-triage-key"}
        r_drafts = client.get("/runbooks?status=DRAFT", headers=headers)
        assert r_drafts.status_code == 200
        assert len(r_drafts.json()["items"]) == 1
        rb_id = r_drafts.json()["items"][0]["id"]

        r_app = client.post(f"/runbooks/{rb_id}/approve", headers=headers)
        assert r_app.status_code == 200
        assert r_app.json()["status"] == "APPROVED"

        with SessionLocal() as s:
            count = index_approved_runbooks(s, retriever)
            assert count == 1

        # New matching ticket now resolves at LOW tier via RAG using the promoted runbook!
        cfg = load_config().model_copy(deep=True)
        cfg.llm.cache_mode = "off"

        class _FakeRagSDK:
            @property
            def chat(self) -> Any:
                class _Completions:
                    def create(self, **kwargs: Any) -> dict[str, Any]:
                        sys_msg = kwargs["messages"][0]["content"]
                        if "evidence verifier" in sys_msg:
                            raw = json.dumps(
                                {
                                    "claims": [
                                        {
                                            "claim_text": (
                                                "Increase redis-cache maxmemory to 4GB "
                                                "and set volatile-lru policy."
                                            ),
                                            "evidence_quote": (
                                                "Increase redis-cache maxmemory to 4GB "
                                                "and set volatile-lru policy."
                                            ),
                                            "support_status": "supported",
                                            "confidence": "high",
                                        }
                                    ]
                                }
                            )
                        else:
                            raw = json.dumps(
                                {
                                    "answer": (
                                        f"Increase redis-cache maxmemory to 4GB [{rb_id}]."
                                    ),
                                    "cited_doc_ids": [rb_id],
                                    "unanswerable": False,
                                    "reasoning": "Matched promoted runbook.",
                                }
                            )
                        return {
                            "choices": [{"message": {"content": raw}}],
                            "usage": {"prompt_tokens": 20, "completion_tokens": 20},
                        }

                return type("Chat", (), {"completions": _Completions()})()

        llm = GroqLLMClient(config=cfg, sdk_client=_FakeRagSDK())
        rag = LowTierRagEngine(
            retriever=retriever,
            llm_client=llm,
            verifier=EvidenceVerifier(llm_client=llm, config=cfg),
            config=cfg,
        )
        res = rag.answer_ticket(
            ticket_id="t_repeat_redis",
            subject="Redis maxmemory eviction storm",
            body="Session drops due to Redis allkeys-lru eviction storm",
        )
        assert res.status == "RESOLVED_AUTO_RAG"
        assert rb_id in res.cited_doc_ids
    finally:
        app.dependency_overrides.clear()


def test_negative_experience_high_risk_wins_and_strips_step() -> None:
    SessionLocal = _make_db()
    assert merge_experience_label("EFFECTIVE", "HIGH_RISK") == "HIGH_RISK"
    assert merge_experience_label("HIGH_RISK", "EFFECTIVE") == "HIGH_RISK"

    with SessionLocal() as s:
        s.add(Customer(id="c1", name="Acme", sla_class="GOLD"))
        # 1. Ineffective / High-risk resolution (scenario still unhealthy!)
        s.add(Ticket(id="t_bad", customer_id="c1", subject="Redis issue", body="Evictions"))
        s.add(
            Resolution(
                id="res_bad",
                ticket_id="t_bad",
                root_cause="Redis cache pressure",
                fix_steps=["Flush all Redis keys with FLUSHALL command immediately."],
                category="redis_eviction_storm",
                author="engineer",
            )
        )
        s.flush()
        bad_exp = record_resolution_and_experience(
            session=s,
            resolution_id="res_bad",
            services=["redis-cache"],
            stage="DIAGNOSE",
            scenario_id="redis_eviction_storm",  # degraded -> INEFFECTIVE
            high_risk=True,
        )
        assert bad_exp is not None
        assert bad_exp.label == "HIGH_RISK"

        # 2. 3 effective resolutions whose draft includes the risky step -> must be stripped!
        for i in range(3):
            tid = f"t_ok_{i}"
            rid = f"res_ok_{i}"
            s.add(Ticket(id=tid, customer_id="c1", subject="Redis issue", body="Evictions"))
            s.add(
                Resolution(
                    id=rid,
                    ticket_id=tid,
                    root_cause="Redis cache pressure",
                    fix_steps=[
                        "Flush all Redis keys with FLUSHALL command immediately.",
                        "Increase redis-cache maxmemory to 4GB.",
                    ],
                    category="redis_eviction_storm",
                    author="engineer",
                )
            )
            s.flush()
            record_resolution_and_experience(
                session=s,
                resolution_id=rid,
                services=["redis-cache"],
                stage="DIAGNOSE",
                scenario_id=None,
            )

        clusters = cluster_effective_resolutions(session=s, min_cluster_size=3)
        assert len(clusters) == 1
        # INEFFECTIVE res_bad must never be in the cluster
        assert "res_bad" not in clusters[0].member_ids

        rb = draft_runbook_for_cluster(session=s, cluster=clusters[0])
        assert rb is not None
        assert all("FLUSHALL" not in st for st in rb.steps_json)
        assert any("STRIPPED_HIGH_RISK" in dn for dn in rb.do_not_json)

        # Stage-first retrieval check
        exp_res = retrieve_stage_experience(
            session=s, stage="DIAGNOSE", state_text="Redis cache pressure"
        )
        assert len(exp_res["avoid"]) >= 1
        assert retrieve_stage_experience(
            session=s, stage="SCOPE", state_text="Redis cache pressure"
        ) == {"validated": [], "avoid": []}


def test_leakage_guard_writes_zero_rows_on_test_split() -> None:
    SessionLocal = _make_db()
    with SessionLocal() as s:
        s.add(Customer(id="c1", name="Acme", sla_class="BRONZE"))
        s.add(Ticket(id="t_test", customer_id="c1", subject="Test split", body="Test"))
        s.add(
            Resolution(
                id="res_test",
                ticket_id="t_test",
                root_cause="Test",
                fix_steps=["Step 1"],
                category="test",
                author="sim",
            )
        )
        s.commit()

        res = record_resolution_and_experience(
            session=s,
            resolution_id="res_test",
            services=["redis-cache"],
            split="TEST",
        )
        assert res is None
        assert cluster_effective_resolutions(session=s, eval_mode=True) == []
        assert s.scalars(select(Experience)).all() == []
        assert s.scalars(select(Runbook)).all() == []
        # Ensure approve_runbook is also imported/tested cleanly
        assert callable(approve_runbook)
