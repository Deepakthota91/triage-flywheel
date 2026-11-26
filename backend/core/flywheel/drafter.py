from __future__ import annotations

import json
import re
import uuid
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config import AppConfig, load_config
from backend.core.rag.embeddings import Embedder, cosine_similarity
from backend.core.rag.retriever import HybridRetriever
from backend.db.models import Cluster, Experience, Resolution, Runbook
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

RUNBOOK_DRAFTER_PROMPT = """You are a senior SRE writing an internal diagnostic runbook.
Respond with strict JSON:
- title: short runbook title
- trigger_signature: symptoms and keywords that match this failure pattern
- steps: 3-5 ordered, read-only diagnostic & safe resolution steps
- do_not: actions that caused harm or failed (must never be recommended)
- failed_hypotheses: plausible causes that proved wrong in this cluster"""

_TOK_RE = re.compile(r"[a-z0-9_]+")


class RunbookDraftLLM(BaseModel):
    title: str
    trigger_signature: str
    steps: list[str]
    do_not: list[str]
    failed_hypotheses: list[str]


def strip_high_risk_steps(
    steps: list[str],
    high_risk_summaries: list[str],
) -> tuple[list[str], list[str]]:
    """Remove any drafted step matching a HIGH_RISK / INEFFECTIVE record and flag it."""
    if not high_risk_summaries:
        return steps, []

    risk_token_sets = [set(_TOK_RE.findall(s.lower())) for s in high_risk_summaries]
    kept: list[str] = []
    flagged: list[str] = []
    for step in steps:
        s_toks = {t for t in _TOK_RE.findall(step.lower()) if len(t) >= 4}
        is_risky = False
        if s_toks:
            for r_toks in risk_token_sets:
                overlap = len(s_toks & r_toks) / len(s_toks)
                if overlap >= 0.50:
                    is_risky = True
                    break
        if is_risky:
            flagged.append(f"STRIPPED_HIGH_RISK: {step}")
        else:
            kept.append(step)
    return kept, flagged


def cluster_effective_resolutions(
    *,
    session: Session,
    min_cluster_size: int = 3,
    similarity_threshold: float = 0.65,
    eval_mode: bool = False,
) -> list[Cluster]:
    """Cluster EFFECTIVE resolutions into recurring patterns (never INEFFECTIVE)."""
    if eval_mode:
        return []

    effective_res = list(
        session.scalars(
            select(Resolution).where(Resolution.effect_label == "EFFECTIVE")
        ).all()
    )
    clusters_raw: list[list[Resolution]] = []
    for res in effective_res:
        if not res.embedding:
            continue
        placed = False
        for group in clusters_raw:
            if cosine_similarity(res.embedding, group[0].embedding) >= similarity_threshold:
                group.append(res)
                placed = True
                break
        if not placed:
            clusters_raw.append([res])

    created: list[Cluster] = []
    for group in clusters_raw:
        if len(group) < min_cluster_size:
            continue
        dim = len(group[0].embedding)
        centroid = [
            sum(r.embedding[i] for r in group) / len(group) for i in range(dim)
        ]
        cl = Cluster(
            id=f"clu_{uuid.uuid4().hex[:12]}",
            centroid=centroid,
            member_ids=[r.id for r in group],
        )
        session.add(cl)
        created.append(cl)
    session.commit()
    return created


def draft_runbook_for_cluster(
    *,
    session: Session,
    cluster: Cluster,
    llm_client: GroqLLMClient | None = None,
    config: AppConfig | None = None,
    eval_mode: bool = False,
) -> Runbook | None:
    """Draft a diagnostic runbook (status=DRAFT) for a cluster, stripping high-risk steps."""
    if eval_mode:
        return None

    _cfg = config or load_config()
    members = [
        r
        for rid in cluster.member_ids
        if (r := session.get(Resolution, rid)) is not None and r.effect_label == "EFFECTIVE"
    ]
    if not members:
        return None

    bad_exp = list(
        session.scalars(
            select(Experience).where(Experience.label.in_(["HIGH_RISK", "INEFFECTIVE"]))
        ).all()
    )
    high_risk_texts = [e.action_summary for e in bad_exp]

    title = f"Runbook: {members[0].category} ({members[0].root_cause[:40]})"
    trigger = f"{members[0].category} {members[0].root_cause}"
    steps = list(members[0].fix_steps)
    do_not: list[str] = []
    failed_hyps: list[str] = []

    if llm_client is not None:
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": RUNBOOK_DRAFTER_PROMPT},
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "resolutions": [
                            {
                                "root_cause": m.root_cause,
                                "fix_steps": m.fix_steps,
                                "category": m.category,
                            }
                            for m in members
                        ],
                        "negative_experience": high_risk_texts,
                    },
                    ensure_ascii=True,
                ),
            },
        ]
        try:
            draft_llm, _ = llm_client.call_structured(
                component="runbook_drafter",
                messages=messages,
                response_model=RunbookDraftLLM,
            )
            title = draft_llm.title or title
            trigger = draft_llm.trigger_signature or trigger
            steps = draft_llm.steps or steps
            do_not = list(draft_llm.do_not)
            failed_hyps = list(draft_llm.failed_hypotheses)
        except MalformedLLMOutputError:
            pass

    safe_steps, stripped_flags = strip_high_risk_steps(steps, high_risk_texts)
    do_not.extend(stripped_flags)

    emb = Embedder().embed(f"{title} {trigger} {' '.join(safe_steps)}")
    rb = Runbook(
        id=f"rb_{uuid.uuid4().hex[:12]}",
        title=title,
        trigger_signature=trigger,
        steps_json=safe_steps,
        do_not_json=do_not,
        failed_hypotheses_json=failed_hyps,
        status="DRAFT",
        source_cluster_id=cluster.id,
        version=1,
        embedding=emb,
    )
    session.add(rb)
    session.commit()
    return rb


def index_approved_runbooks(session: Session, retriever: HybridRetriever) -> int:
    """Index all APPROVED runbooks into HybridRetriever so future tickets resolve at Low tier."""
    approved = list(
        session.scalars(select(Runbook).where(Runbook.status == "APPROVED")).all()
    )
    if not approved:
        return 0
    existing_docs = [
        {
            "doc_id": c.doc_id,
            "source": c.source,
            "title": c.title,
            "category": c.category,
            "text": c.text,
            "embedding": c.embedding,
        }
        for c in retriever.chunks
        if not c.doc_id.startswith("rb_")
    ]
    for rb in approved:
        steps_text = " ".join(f"{i + 1}. {s}" for i, s in enumerate(rb.steps_json))
        do_not_text = f" Do not: {'; '.join(rb.do_not_json)}." if rb.do_not_json else ""
        existing_docs.append(
            {
                "doc_id": rb.id,
                "source": f"runbooks/{rb.id}.md",
                "title": rb.title,
                "category": "runbook",
                "text": (
                    f"Trigger: {rb.trigger_signature}. "
                    f"Resolution steps: {steps_text}.{do_not_text}"
                ),
            }
        )
    retriever.index_docs(existing_docs)
    return len(approved)


def approve_runbook(
    session: Session, runbook_id: str, retriever: HybridRetriever | None = None
) -> Runbook:
    rb = session.get(Runbook, runbook_id)
    if rb is None:
        raise KeyError(f"Runbook '{runbook_id}' not found")
    rb.status = "APPROVED"
    session.commit()
    if retriever is not None:
        index_approved_runbooks(session, retriever)
    return rb


def reject_runbook(session: Session, runbook_id: str) -> Runbook:
    rb = session.get(Runbook, runbook_id)
    if rb is None:
        raise KeyError(f"Runbook '{runbook_id}' not found")
    rb.status = "REJECTED"
    session.commit()
    return rb
