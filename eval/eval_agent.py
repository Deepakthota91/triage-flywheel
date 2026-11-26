from __future__ import annotations

import json
from typing import Any

from backend.config import find_repo_root, load_config
from backend.core.agent import ModerateAgentRunner
from backend.core.evidence import EvidenceVerifier
from backend.llm.client import GroqLLMClient


def run_agent_eval(limit_moderate: int = 10, cache_mode: str = "record") -> dict[str, Any]:
    root = find_repo_root()
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = cache_mode

    client = GroqLLMClient(config=cfg)
    verifier = EvidenceVerifier(llm_client=client, config=cfg)
    runner = ModerateAgentRunner(llm_client=client, verifier=verifier, config=cfg)

    tickets: list[dict[str, Any]] = json.loads(
        (root / "eval/datasets/tickets.json").read_text(encoding="utf-8")
    )
    # Pick 10 distinct scenarios from MODERATE tickets
    seen_scenarios: set[str] = set()
    mod_tickets: list[dict[str, Any]] = []
    for t in tickets:
        scen = t.get("scenario_id")
        if t["tier"] == "MODERATE" and scen and scen not in seen_scenarios:
            seen_scenarios.add(scen)
            mod_tickets.append(t)
        if len(mod_tickets) >= limit_moderate:
            break

    correct_diag = 0
    resolved = 0
    for t in mod_tickets:
        res = runner.run(
            ticket_id=t["id"],
            subject=t["subject"],
            body=t["body"],
            fault_type=t["fault_type"],
            scenario_id=t["scenario_id"],
        )
        if res.status == "RESOLVED_AUTO_AGENT":
            resolved += 1
        # Check if root cause / affected service was accurately identified
        expected_rc = t["root_cause_id"].lower()
        diag_blob = json.dumps(
            {
                "rc": res.root_cause_id,
                "hyps": res.hypotheses,
                "draft": res.remediation_draft,
            }
        ).lower()
        key_terms = [tok for tok in expected_rc.replace("rc_", "").split("_") if len(tok) >= 3]
        if sum(1 for k in key_terms if k in diag_blob) >= max(1, len(key_terms) // 2):
            correct_diag += 1

    return {
        "total": len(mod_tickets),
        "resolved_auto": resolved,
        "root_cause_accuracy": correct_diag / len(mod_tickets) if mod_tickets else 0.0,
    }


if __name__ == "__main__":
    print(json.dumps(run_agent_eval(limit_moderate=10, cache_mode="record"), indent=2))
