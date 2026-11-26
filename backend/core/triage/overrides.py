from __future__ import annotations

from backend.config import AppConfig
from backend.core.triage.schemas import (
    SentimentLabel,
    TierLabel,
    TriageInput,
    TriageLLMOutput,
)

TIER_ORDER: dict[TierLabel, int] = {"LOW": 0, "MODERATE": 1, "HARD": 2}
ORDER_TO_TIER: dict[int, TierLabel] = {0: "LOW", 1: "MODERATE", 2: "HARD"}

HARD_KEYWORDS: tuple[str, ...] = (
    "outage",
    "data loss",
    "data_loss",
    "split-brain",
    "split_brain",
    "security breach",
    "security_breach",
    "breach",
    "ransomware",
)


def _bump_tier(tier: TierLabel) -> TierLabel:
    return ORDER_TO_TIER[min(2, TIER_ORDER[tier] + 1)]


def _at_least(tier: TierLabel, floor: TierLabel) -> TierLabel:
    return ORDER_TO_TIER[max(TIER_ORDER[tier], TIER_ORDER[floor])]


def apply_routing_overrides(
    llm_output: TriageLLMOutput,
    ticket: TriageInput,
    final_sentiment: SentimentLabel,
    cfg: AppConfig,
) -> tuple[TierLabel, bool, list[str]]:
    """Apply deterministic Section 7.1 routing overrides. Never lowers a tier."""
    tier: TierLabel = llm_output.tier
    applied: list[str] = []
    repeat_frustrated = False

    # 1. PLATINUM + urgency >= 4 -> never below MODERATE
    if ticket.sla_class == "PLATINUM" and llm_output.urgency >= 4:
        new_tier = _at_least(tier, "MODERATE")
        if new_tier != tier:
            applied.append("platinum_high_urgency_floor")
        tier = new_tier

    # 2. Outage / data loss / security breach signals or text -> HARD
    combined_text = f"{ticket.subject} {ticket.body} {' '.join(llm_output.signals)}".lower()
    if any(kw in combined_text for kw in HARD_KEYWORDS):
        if tier != "HARD":
            applied.append("critical_keyword_hard")
        tier = "HARD"

    # 3. HARDWARE / THIRD_PARTY fault_type -> HARD
    if llm_output.fault_type in {"HARDWARE", "THIRD_PARTY"}:
        if tier != "HARD":
            applied.append("hardware_or_third_party_hard")
        tier = "HARD"

    # 4. Low model confidence (< 0.6) -> bump tier by one
    conf_thresh = float(cfg.triage.get("confidence_bump_threshold", 0.6))
    if llm_output.confidence < conf_thresh:
        new_tier = _bump_tier(tier)
        if new_tier != tier:
            applied.append("low_confidence_bump")
        tier = new_tier

    # 5. High frustration (>= 0.7) on GOLD/PLATINUM -> bump tier by one (raise-only)
    frust_thresh = float(cfg.triage.get("frustration_bump_threshold", 0.7))
    if llm_output.frustration >= frust_thresh and ticket.sla_class in {"GOLD", "PLATINUM"}:
        new_tier = _bump_tier(tier)
        if new_tier != tier:
            applied.append("gold_platinum_frustration_bump")
        tier = new_tier

    # 6. Repeat contact with NEGATIVE sentiment -> bump tier by one + repeat_frustrated flag
    if ticket.is_repeat_contact and final_sentiment == "NEGATIVE":
        repeat_frustrated = True
        new_tier = _bump_tier(tier)
        if new_tier != tier:
            applied.append("repeat_frustrated_bump")
        tier = new_tier

    return tier, repeat_frustrated, applied
