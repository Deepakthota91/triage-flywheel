from __future__ import annotations

import json
import math
import re
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.core.rag.embeddings import Embedder, cosine_similarity
from backend.db.models import DocChunk

_TOK_RE = re.compile(r"[a-z0-9_]+")
_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for",
    "from", "how", "i", "in", "is", "it", "my", "of", "on", "or", "the",
    "this", "to", "we", "what", "when", "where", "which", "with", "you", "your",
}


def _tokenize(text: str) -> list[str]:
    return [t for t in _TOK_RE.findall(text.lower()) if t not in _STOPWORDS]


class IndexedChunk(BaseModel):
    doc_id: str
    tenant_id: str = "default"
    service_id: str | None = None
    valid_until: datetime | None = None
    source: str
    title: str
    category: str
    text: str
    embedding: list[float]


class RetrievedChunk(BaseModel):
    doc_id: str
    source: str
    title: str
    category: str
    text: str
    score: float
    vector_score: float
    keyword_score: float


class HybridRetriever:
    """Hybrid vector + BM25-weighted keyword retriever over documentation chunks."""

    def __init__(self, embedder: Embedder | None = None) -> None:
        self.embedder = embedder or Embedder()
        self.chunks: list[IndexedChunk] = []
        self._doc_tokens: list[Counter[str]] = []
        self._idf: dict[str, float] = {}
        self._avg_len: float = 1.0

    def index_docs(self, docs: list[dict[str, Any]]) -> None:
        self.chunks = []
        self._doc_tokens = []
        df: Counter[str] = Counter()

        for d in docs:
            full_text = f"{d.get('title', '')} {d.get('text', '')}"
            emb = d.get("embedding") or self.embedder.embed(full_text)
            raw_vu = d.get("valid_until")
            parsed_vu = (
                datetime.fromisoformat(raw_vu)
                if isinstance(raw_vu, str)
                else raw_vu
            )
            chunk = IndexedChunk(
                doc_id=str(d["doc_id"]),
                tenant_id=str(d.get("tenant_id", "default")),
                service_id=d.get("service_id"),
                valid_until=parsed_vu,
                source=str(d.get("source", "")),
                title=str(d.get("title", "")),
                category=str(d.get("category", "general")),
                text=str(d["text"]),
                embedding=list(emb),
            )
            self.chunks.append(chunk)
            toks = _tokenize(full_text)
            counts = Counter(toks)
            self._doc_tokens.append(counts)
            for term in counts:
                df[term] += 1

        n_docs = max(1, len(self.chunks))
        self._idf = {
            term: math.log((n_docs - freq + 0.5) / (freq + 0.5) + 1.0)
            for term, freq in df.items()
        }
        total_len = sum(sum(c.values()) for c in self._doc_tokens)
        self._avg_len = total_len / n_docs if total_len else 1.0

    def load_from_json(self, path: Path) -> None:
        docs: list[dict[str, Any]] = json.loads(path.read_text(encoding="utf-8"))
        self.index_docs(docs)

    def persist_to_db(self, session: Session) -> None:
        for ch in self.chunks:
            existing = session.get(DocChunk, ch.doc_id)
            if existing is None:
                session.add(
                    DocChunk(
                        id=ch.doc_id,
                        source=ch.source,
                        title=ch.title,
                        category=ch.category,
                        text=ch.text,
                        embedding=ch.embedding,
                    )
                )
        session.commit()

    def _bm25_score(self, query_tokens: list[str], doc_idx: int) -> float:
        if not query_tokens:
            return 0.0
        counts = self._doc_tokens[doc_idx]
        doc_len = sum(counts.values()) or 1
        k1 = 1.5
        b = 0.75
        score = 0.0
        max_possible = 0.0
        for tok in set(query_tokens):
            idf = self._idf.get(tok, 0.0)
            max_possible += idf * (k1 + 1.0)
            tf = counts.get(tok, 0)
            if tf > 0:
                denom = tf + k1 * (1.0 - b + b * (doc_len / self._avg_len))
                score += idf * (tf * (k1 + 1.0)) / denom
        if max_possible <= 0.0:
            return 0.0
        return min(1.0, score / max_possible)

    def search(
        self,
        query: str,
        top_k: int = 5,
        tenant_id: str | None = None,
        service_id: str | None = None,
        now: datetime | None = None,
    ) -> list[RetrievedChunk]:
        if not self.chunks:
            return []
        ref_now = now or datetime.now(UTC)
        q_emb = self.embedder.embed(query)
        q_tokens = _tokenize(query)

        scored: list[RetrievedChunk] = []
        for idx, ch in enumerate(self.chunks):
            if tenant_id is not None and ch.tenant_id != tenant_id:
                continue
            if service_id is not None and ch.service_id != service_id:
                continue
            if ch.valid_until is not None:
                vu = (
                    ch.valid_until.replace(tzinfo=UTC)
                    if ch.valid_until.tzinfo is None
                    else ch.valid_until
                )
                if vu < ref_now:
                    continue
            vec_s = cosine_similarity(q_emb, ch.embedding)
            kw_s = self._bm25_score(q_tokens, idx)
            hybrid = 0.45 * vec_s + 0.55 * kw_s
            scored.append(
                RetrievedChunk(
                    doc_id=ch.doc_id,
                    source=ch.source,
                    title=ch.title,
                    category=ch.category,
                    text=ch.text,
                    score=round(hybrid, 4),
                    vector_score=round(vec_s, 4),
                    keyword_score=round(kw_s, 4),
                )
            )
        scored.sort(key=lambda r: r.score, reverse=True)
        return scored[:top_k]
