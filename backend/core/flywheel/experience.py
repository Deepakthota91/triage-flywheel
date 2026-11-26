from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.agent.tools import TelemetryAdapter
from backend.core.flywheel.probes import validate_resolution_effect
from backend.core.rag.embeddings import Embedder, cosine_similarity
from backend.db.models import Experience, Resolution

LABEL_PRECEDENCE: dict[str, int] = {
    "HIGH_RISK": 3,
    "INEFFECTIVE": 2,
    "EFFECTIVE": 1,
}


def merge_experience_label(existing_label: str, new_label: str) -> str:
    """Section 7.5 rule: HIGH_RISK wins over EFFECTIVE on merge."""
    if LABEL_PRECEDENCE.get(new_label, 0) >= LABEL_PRECEDENCE.get(existing_label, 0):
        return new_label
    return existing_label


def record_resolution_and_experience(
    *,
    session: Session,
    resolution_id: str,
    services: list[str],
    stage: str = "DIAGNOSE",
    adapter: TelemetryAdapter | None = None,
    scenario_id: str | None = None,
    eval_mode: bool = False,
    split: str = "TRAIN",
    high_risk: bool = False,
) -> Experience | None:
    """Embed resolution, validate effect via probes, and record experience (no test leakage)."""
    if eval_mode or split.upper() == "TEST":
        return None

    res = session.get(Resolution, resolution_id)
    if res is None:
        raise KeyError(f"Resolution '{resolution_id}' not found")

    embedder = Embedder()
    summary_text = f"{res.category} | {res.root_cause} | {' ; '.join(res.fix_steps)}"
    emb = embedder.embed(summary_text)
    effect_label, probe_results = validate_resolution_effect(
        services=services,
        adapter=adapter,
        scenario_id=scenario_id,
    )

    res.embedding = emb
    res.effect_label = effect_label
    res.probe_results_json = probe_results

    exp_label = "HIGH_RISK" if high_risk else effect_label
    if exp_label == "UNKNOWN":
        exp_label = "INEFFECTIVE"

    # Merge with similar existing experience if cosine >= 0.85; HIGH_RISK wins
    existing_rows = list(
        session.scalars(select(Experience).where(Experience.stage == stage)).all()
    )
    for row in existing_rows:
        if cosine_similarity(emb, row.state_embedding) >= 0.85:
            row.label = merge_experience_label(row.label, exp_label)
            if exp_label == "HIGH_RISK":
                row.action_summary = summary_text
                row.feedback_summary = f"Marked HIGH_RISK from {resolution_id}"
            session.commit()
            return row

    exp = Experience(
        id=f"exp_{uuid.uuid4().hex[:12]}",
        resolution_id=res.id,
        stage=stage,
        state_embedding=emb,
        action_summary=summary_text,
        label=exp_label,
        feedback_summary=f"Probe={effect_label}",
    )
    session.add(exp)
    session.commit()
    return exp


def retrieve_stage_experience(
    *,
    session: Session,
    stage: str,
    state_text: str,
    top_k: int = 5,
) -> dict[str, list[dict[str, Any]]]:
    """Stage-first retrieval (Section 7.5): filter by stage first, then rank by similarity."""
    embedder = Embedder()
    q_emb = embedder.embed(state_text)
    rows = list(session.scalars(select(Experience).where(Experience.stage == stage)).all())

    scored: list[tuple[float, Experience]] = [
        (cosine_similarity(q_emb, r.state_embedding), r) for r in rows
    ]
    scored.sort(key=lambda x: x[0], reverse=True)

    validated: list[dict[str, Any]] = []
    avoid: list[dict[str, Any]] = []
    for sim, r in scored[: top_k * 2]:
        item = {
            "id": r.id,
            "label": r.label,
            "similarity": round(sim, 4),
            "action_summary": r.action_summary,
            "feedback_summary": r.feedback_summary,
        }
        if r.label == "EFFECTIVE" and len(validated) < top_k:
            validated.append(item)
        elif r.label in {"HIGH_RISK", "INEFFECTIVE"} and len(avoid) < top_k:
            avoid.append(item)

    return {"validated": validated, "avoid": avoid}
