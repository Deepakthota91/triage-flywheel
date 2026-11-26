from __future__ import annotations

from dataclasses import dataclass

from backend.core.rag import HybridRetriever


@dataclass(frozen=True)
class BaselineResult:
    ticket_id: str
    predicted_tier: str
    resolved_auto: bool
    correct_resolution: bool
    false_deflection: bool
    simulated_mttr_seconds: float


def run_baseline_ticket(
    *,
    ticket: dict[str, object],
    retriever: HybridRetriever,
) -> BaselineResult:
    """Linear baseline (Section 7.6): keyword/RAG -> auto-close if score >= 0.20, else human."""
    subject = str(ticket["subject"])
    body = str(ticket["body"])
    true_tier = str(ticket["tier"])

    hits = retriever.search(f"{subject}\n{body}", top_k=1)
    top_score = hits[0].score if hits else 0.0

    # Baseline lacks claim-evidence overlap check & Moderate agent loop:
    # it naively auto-closes any ticket with retrieval score >= 0.20
    if top_score >= 0.20:
        predicted_tier = "LOW"
        resolved_auto = True
        correct = true_tier == "LOW"
        false_deflect = true_tier != "LOW"
        # False deflections trigger customer reopen + full human resolution rework
        mttr = 5.0 if not false_deflect else 1805.0
    else:
        predicted_tier = "HARD"
        resolved_auto = False
        correct = True  # human eventually resolves after simulated delay
        false_deflect = False
        mttr = 1800.0 if true_tier == "HARD" else 900.0

    return BaselineResult(
        ticket_id=str(ticket["id"]),
        predicted_tier=predicted_tier,
        resolved_auto=resolved_auto,
        correct_resolution=correct,
        false_deflection=false_deflect,
        simulated_mttr_seconds=mttr,
    )
