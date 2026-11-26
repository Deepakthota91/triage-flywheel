from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select

from backend.app.deps import DbSession, require_api_key
from backend.db.models import (
    Cluster,
    Escalation,
    Experience,
    LLMCall,
    Resolution,
    Runbook,
    Ticket,
)
from eval.run_benchmark import run_benchmark

router = APIRouter(
    tags=["metrics-eval"],
    dependencies=[Depends(require_api_key)],
)


@router.get("/metrics/summary")
def metrics_summary(db: DbSession) -> dict[str, Any]:
    tickets = list(db.scalars(select(Ticket)).all())
    escs = list(db.scalars(select(Escalation)).all())
    calls = list(db.scalars(select(LLMCall)).all())

    total = len(tickets)
    by_tier = {"LOW": 0, "MODERATE": 0, "HARD": 0}
    auto_resolved = 0
    mttrs: list[float] = []
    for t in tickets:
        if t.tier in by_tier:
            by_tier[t.tier] += 1
        if t.status == "RESOLVED" and t.resolution_source in {"AUTO_RAG", "AUTO_AGENT"}:
            auto_resolved += 1
        if t.resolved_at is not None:
            mttrs.append(max(0.0, (t.resolved_at - t.created_at).total_seconds()))

    total_cost = sum(c.cost_usd for c in calls)
    return {
        "total_tickets": total,
        "by_tier": by_tier,
        "deflection_rate": round(auto_resolved / total, 4) if total else 0.0,
        "escalation_rate": round(len(escs) / total, 4) if total else 0.0,
        "mttr_seconds": round(sum(mttrs) / len(mttrs), 2) if mttrs else 0.0,
        "avg_cost_usd": round(total_cost / total, 6) if total else 0.0,
    }


@router.get("/metrics/flywheel")
def metrics_flywheel(db: DbSession) -> dict[str, Any]:
    resolutions = list(db.scalars(select(Resolution)).all())
    clusters = list(db.scalars(select(Cluster)).all())
    runbooks = list(db.scalars(select(Runbook)).all())
    experiences = list(db.scalars(select(Experience)).all())

    effective = sum(1 for r in resolutions if r.effect_label == "EFFECTIVE")
    draft_rb = sum(1 for rb in runbooks if rb.status == "DRAFT")
    approved_rb = sum(1 for rb in runbooks if rb.status == "APPROVED")
    high_risk = sum(1 for e in experiences if e.label == "HIGH_RISK")

    return {
        "total_resolutions": len(resolutions),
        "effective_resolutions": effective,
        "clusters": len(clusters),
        "draft_runbooks": draft_rb,
        "approved_runbooks": approved_rb,
        "high_risk_experience": high_risk,
        "knowledge_transfer_rate": (
            round(approved_rb / len(clusters), 4) if clusters else 0.0
        ),
    }


@router.post("/admin/eval/run")
def trigger_eval(system: str = "platform") -> dict[str, Any]:
    summary = run_benchmark()
    if system == "baseline":
        return {"system": "baseline", "metrics": summary["baseline"]}
    return {"system": "platform", "metrics": summary["platform"], "ablation": summary["ablation"]}
