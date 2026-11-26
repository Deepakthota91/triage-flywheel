from __future__ import annotations

import json
from typing import Any

from backend.config import find_repo_root, load_config
from backend.core.evidence import EvidenceVerifier
from backend.core.rag import HybridRetriever, LowTierRagEngine
from backend.llm.client import GroqLLMClient

ADVERSARIAL_UNANSWERABLE: list[dict[str, str]] = [
    {
        "id": "adv_001",
        "subject": "Kubernetes GPU passthrough for CUDA",
        "body": "How do I enable NVIDIA MIG slicing in our bare-metal Kubernetes cluster?",
    },
    {
        "id": "adv_002",
        "subject": "Cryptocurrency refund policy",
        "body": "Can we get a refund in Bitcoin for an annual enterprise contract?",
    },
    {
        "id": "adv_003",
        "subject": "Windows XP desktop client installer",
        "body": "Where can I download the 32-bit Windows XP desktop app?",
    },
]


def run_rag_eval(limit_low: int = 12, cache_mode: str = "record") -> dict[str, Any]:
    root = find_repo_root()
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = cache_mode

    retriever = HybridRetriever()
    retriever.load_from_json(root / "eval/datasets/docs.json")

    client = GroqLLMClient(config=cfg)
    verifier = EvidenceVerifier(llm_client=client, config=cfg)
    engine = LowTierRagEngine(
        retriever=retriever, llm_client=client, verifier=verifier, config=cfg
    )

    tickets: list[dict[str, Any]] = json.loads(
        (root / "eval/datasets/tickets.json").read_text(encoding="utf-8")
    )
    low_tickets = [t for t in tickets if t["tier"] == "LOW"][:limit_low]

    resolved_ok = 0
    uncited_answers = 0
    for t in low_tickets:
        res = engine.answer_ticket(
            ticket_id=t["id"],
            subject=t["subject"],
            body=t["body"],
            sentiment=t["sentiment"],
        )
        if res.status == "RESOLVED_AUTO_RAG":
            if not res.cited_doc_ids:
                uncited_answers += 1
            else:
                resolved_ok += 1

    adv_escalated = 0
    for adv in ADVERSARIAL_UNANSWERABLE:
        res = engine.answer_ticket(
            ticket_id=adv["id"],
            subject=adv["subject"],
            body=adv["body"],
        )
        if res.status == "ESCALATE_MODERATE":
            adv_escalated += 1

    return {
        "low_total": len(low_tickets),
        "low_accuracy": resolved_ok / len(low_tickets) if low_tickets else 0.0,
        "uncited_answers": uncited_answers,
        "adversarial_total": len(ADVERSARIAL_UNANSWERABLE),
        "adversarial_escalated": adv_escalated,
    }


if __name__ == "__main__":
    print(json.dumps(run_rag_eval(limit_low=12, cache_mode="record"), indent=2))
