from __future__ import annotations

import json
from typing import Any

from backend.config import find_repo_root, load_config
from backend.core.evidence import EvidenceVerifier
from backend.core.rag import HybridRetriever, LowTierRagEngine
from backend.llm.client import GroqLLMClient


class _RoutedFakeSDK:
    """Routes rag_answer vs rag_verifier calls deterministically for unit tests."""

    def __init__(self, answer_payload: dict[str, Any], verifier_payload: dict[str, Any]) -> None:
        self.answer_raw = json.dumps(answer_payload)
        self.verifier_raw = json.dumps(verifier_payload)

    @property
    def chat(self) -> Any:
        outer = self

        class _Completions:
            def create(self, **kwargs: Any) -> dict[str, Any]:
                sys_msg = kwargs["messages"][0]["content"]
                raw = outer.verifier_raw if "evidence verifier" in sys_msg else outer.answer_raw
                return {
                    "choices": [{"message": {"content": raw}}],
                    "usage": {"prompt_tokens": 15, "completion_tokens": 20},
                }

        return type("Chat", (), {"completions": _Completions()})()


def _build_retriever() -> HybridRetriever:
    root = find_repo_root()
    retriever = HybridRetriever()
    retriever.load_from_json(root / "eval/datasets/docs.json")
    return retriever


def test_hybrid_retriever_finds_expected_docs() -> None:
    retriever = _build_retriever()
    hits = retriever.search("How do I rotate my API key without downtime?", top_k=3)
    assert len(hits) == 3
    assert "api key" in hits[0].title.lower()
    assert hits[0].score > 0.35


def test_rag_adversarial_unanswerable_escalates() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    retriever = _build_retriever()

    sdk = _RoutedFakeSDK(
        answer_payload={
            "answer": "",
            "cited_doc_ids": [],
            "unanswerable": True,
            "reasoning": "Not in documentation.",
        },
        verifier_payload={"claims": []},
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    engine = LowTierRagEngine(retriever=retriever, llm_client=client, config=cfg)

    res = engine.answer_ticket(
        ticket_id="tkt_adv_1",
        subject="How do I configure Kubernetes GPU passthrough for CUDA?",
        body="Need NVIDIA MIG slicing steps for our bare-metal cluster.",
    )
    assert res.status == "ESCALATE_MODERATE"
    assert res.escalate_reason in {"LOW_RETRIEVAL_SCORE", "GROUNDING_FAIL"}


def test_rag_uncited_answer_is_rejected_and_escalated() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    retriever = _build_retriever()

    sdk = _RoutedFakeSDK(
        answer_payload={
            "answer": "Just rotate your key in settings.",
            "cited_doc_ids": [],  # uncited!
            "unanswerable": False,
            "reasoning": "Answered from memory.",
        },
        verifier_payload={"claims": []},
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    engine = LowTierRagEngine(retriever=retriever, llm_client=client, config=cfg)

    res = engine.answer_ticket(
        ticket_id="tkt_uncited",
        subject="How do I rotate my API key?",
        body="Need API key rotation steps.",
    )
    assert res.status == "ESCALATE_MODERATE"
    assert res.escalate_reason == "GROUNDING_FAIL"


def test_rag_verified_answer_auto_resolves() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    retriever = _build_retriever()
    hits = retriever.search("rotate API key grace period X-API-Key", top_k=1)
    top_id = hits[0].doc_id

    sdk = _RoutedFakeSDK(
        answer_payload={
            "answer": (
                f"Open Settings > Developer > API Keys and click Generate New Key [{top_id}]."
            ),
            "cited_doc_ids": [top_id],
            "unanswerable": False,
            "reasoning": "Directly documented.",
        },
        verifier_payload={
            "claims": [
                {
                    "claim_text": "Old keys remain active for a 24-hour grace period.",
                    "evidence_quote": "Old keys remain active for a 24-hour grace period.",
                    "support_status": "supported",
                    "confidence": "high",
                }
            ]
        },
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    verifier = EvidenceVerifier(llm_client=client, config=cfg)
    engine = LowTierRagEngine(
        retriever=retriever, llm_client=client, verifier=verifier, config=cfg
    )

    res = engine.answer_ticket(
        ticket_id="tkt_ok",
        subject="How do I rotate my API key without downtime?",
        body="Will the old key stop working immediately?",
    )
    assert res.status == "RESOLVED_AUTO_RAG"
    assert res.cited_doc_ids == [top_id]
    assert res.evidence_report is not None
    assert res.evidence_report.all_verified is True


def test_rag_replay_dataset_gate() -> None:
    from eval.eval_rag import run_rag_eval

    metrics = run_rag_eval(limit_low=12, cache_mode="replay")
    assert metrics["low_accuracy"] >= 0.90
    assert metrics["uncited_answers"] == 0
    assert metrics["adversarial_escalated"] == metrics["adversarial_total"]
