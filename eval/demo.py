from __future__ import annotations

import json
from typing import Any

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.config import find_repo_root, load_config
from backend.core.agent import ModerateAgentRunner
from backend.core.evidence import EvidenceVerifier
from backend.core.flywheel import (
    approve_runbook,
    cluster_effective_resolutions,
    draft_runbook_for_cluster,
    index_approved_runbooks,
    record_resolution_and_experience,
)
from backend.core.hitl import EscalationPacketBuilder
from backend.core.rag import HybridRetriever, LowTierRagEngine
from backend.core.triage import TriageEngine, TriageInput
from backend.db.models import Base, Customer, Resolution, Ticket
from backend.llm.client import GroqLLMClient


def run_demo() -> dict[str, Any]:
    """Phase 9 scripted walkthrough: 3 tickets (Low, Moderate, Hard) + 1 flywheel promotion."""
    root = find_repo_root()
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "replay"

    retriever = HybridRetriever()
    retriever.load_from_json(root / "eval/datasets/docs.json")
    llm = GroqLLMClient(config=cfg)
    triage = TriageEngine(llm_client=llm, config=cfg)
    verifier = EvidenceVerifier(llm_client=llm, config=cfg)
    rag = LowTierRagEngine(retriever=retriever, llm_client=llm, verifier=verifier, config=cfg)
    agent = ModerateAgentRunner(llm_client=llm, verifier=verifier, config=cfg)

    tickets: list[dict[str, Any]] = json.loads(
        (root / "eval/datasets/tickets.json").read_text(encoding="utf-8")
    )
    low_t = next(t for t in tickets if t["tier"] == "LOW")
    mod_t = next(t for t in tickets if t["tier"] == "MODERATE")
    hard_t = next(t for t in tickets if t["tier"] == "HARD")

    # 1. Low tier -> Triage + RAG
    tr_low = triage.classify(
        TriageInput(**{k: low_t[k] for k in ["id", "customer_id", "subject", "body", "channel", "created_at", "sla_class", "is_repeat_contact"]})
    )
    rag_res = rag.answer_ticket(
        ticket_id=low_t["id"], subject=low_t["subject"], body=low_t["body"], sentiment=tr_low.sentiment
    )

    # 2. Moderate tier -> Triage + Agent Loop
    tr_mod = triage.classify(
        TriageInput(**{k: mod_t[k] for k in ["id", "customer_id", "subject", "body", "channel", "created_at", "sla_class", "is_repeat_contact"]})
    )
    mod_res = agent.run(
        ticket_id=mod_t["id"],
        subject=mod_t["subject"],
        body=mod_t["body"],
        fault_type=tr_mod.fault_type,
        scenario_id=mod_t["scenario_id"],
    )

    # 3. Hard tier -> Triage + HITL Escalation Packet
    t_hard_in = TriageInput(**{k: hard_t[k] for k in ["id", "customer_id", "subject", "body", "channel", "created_at", "sla_class", "is_repeat_contact"]})
    tr_hard = triage.classify(t_hard_in)
    hard_pkt = EscalationPacketBuilder().build(
        ticket=t_hard_in, triage=tr_hard, stop_reason="HARD_TIER"
    )

    # 4. Flywheel promotion: 3 effective resolutions -> cluster -> draft -> approve -> indexed
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine)
    with SessionLocal() as s:
        s.add(Customer(id="c_demo", name="DemoCorp", sla_class="GOLD"))
        for i in range(3):
            tid = f"t_demo_fw_{i}"
            rid = f"r_demo_fw_{i}"
            s.add(Ticket(id=tid, customer_id="c_demo", subject="Redis eviction", body="Session drops"))
            s.add(
                Resolution(
                    id=rid,
                    ticket_id=tid,
                    root_cause="Redis maxmemory reached",
                    fix_steps=["Increase redis-cache maxmemory to 4GB."],
                    category="redis_eviction_storm",
                )
            )
            s.flush()
            record_resolution_and_experience(
                session=s, resolution_id=rid, services=["redis-cache"], scenario_id=None
            )
        clusters = cluster_effective_resolutions(session=s, min_cluster_size=3)
        rb = draft_runbook_for_cluster(session=s, cluster=clusters[0])
        assert rb is not None
        approve_runbook(s, rb.id, retriever=retriever)
        indexed_count = index_approved_runbooks(s, retriever)

    return {
        "low_ticket": {"id": low_t["id"], "tier": tr_low.tier, "status": rag_res.status},
        "moderate_ticket": {"id": mod_t["id"], "tier": tr_mod.tier, "status": mod_res.status, "root_cause": mod_res.root_cause_id},
        "hard_ticket": {"id": hard_t["id"], "tier": tr_hard.tier, "stop_reason": hard_pkt.stop_reason},
        "flywheel_promotion": {"runbook_id": rb.id, "status": "APPROVED", "indexed_runbooks": indexed_count},
    }


if __name__ == "__main__":
    print(json.dumps(run_demo(), indent=2))
