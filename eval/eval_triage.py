from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.config import find_repo_root, load_config
from backend.core.triage import TriageEngine, TriageInput
from backend.llm.client import GroqLLMClient


def run_triage_eval(
    limit: int | None = None,
    cache_mode: str = "record",
) -> dict[str, Any]:
    root = find_repo_root()
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = cache_mode
    client = GroqLLMClient(config=cfg)
    engine = TriageEngine(llm_client=client, config=cfg)

    tickets_path = root / "eval" / "datasets" / "tickets.json"
    tickets_raw: list[dict[str, Any]] = json.loads(tickets_path.read_text(encoding="utf-8"))
    if limit is not None:
        per_tier = max(1, limit // 3)
        sampled: list[dict[str, Any]] = []
        for tier in ("LOW", "MODERATE", "HARD"):
            sampled.extend([t for t in tickets_raw if t["tier"] == tier][:per_tier])
        tickets_raw = sampled[:limit]

    tier_correct = 0
    sentiment_correct = 0
    total = len(tickets_raw)

    for raw in tickets_raw:
        t_in = TriageInput(
            id=raw["id"],
            customer_id=raw["customer_id"],
            subject=raw["subject"],
            body=raw["body"],
            channel=raw["channel"],
            created_at=raw["created_at"],
            sla_class=raw["sla_class"],
            is_repeat_contact=raw.get("is_repeat_contact", False),
        )
        res = engine.classify(t_in)
        if res.tier == raw["tier"]:
            tier_correct += 1
        if res.sentiment == raw["sentiment"]:
            sentiment_correct += 1

    return {
        "total": total,
        "routing_accuracy": tier_correct / total if total else 0.0,
        "sentiment_accuracy": sentiment_correct / total if total else 0.0,
    }


if __name__ == "__main__":
    summary = run_triage_eval(limit=30, cache_mode="record")
    print(json.dumps(summary, indent=2))
