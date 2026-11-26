from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from backend.config import AppConfig, load_config
from backend.core.evidence import (
    EvidenceReport,
    EvidenceVerifier,
    SourceEvidenceInput,
)
from backend.core.rag.retriever import HybridRetriever, RetrievedChunk
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

RAG_SYSTEM_PROMPT = """You are a grounded enterprise support assistant.
Answer the customer's question ONLY using the provided documentation chunks.
Rules:
1. Every factual statement must be supported by the provided chunks and cite chunk IDs
   inline like [doc_001].
2. Put all cited chunk IDs in `cited_doc_ids`.
3. If the documentation does NOT contain the answer, set `unanswerable` to true,
   `cited_doc_ids` to [], and explain briefly in `reasoning` (do NOT guess or invent).
4. If the customer's tone is NEGATIVE/frustrated, be extra concise and acknowledge impact."""


class RagAnswerLLMOutput(BaseModel):
    answer: str
    cited_doc_ids: list[str] = Field(default_factory=list)
    unanswerable: bool = False
    reasoning: str = ""


class RagResult(BaseModel):
    ticket_id: str
    status: Literal["RESOLVED_AUTO_RAG", "ESCALATE_MODERATE"]
    answer: str | None = None
    cited_doc_ids: list[str] = Field(default_factory=list)
    retrieved_chunks: list[RetrievedChunk] = Field(default_factory=list)
    evidence_report: EvidenceReport | None = None
    escalate_reason: str | None = None


class LowTierRagEngine:
    """F2 Low-Tier Single-Shot RAG with Grounding Gate + Claim–Evidence Verification."""

    def __init__(
        self,
        retriever: HybridRetriever,
        llm_client: GroqLLMClient | None = None,
        verifier: EvidenceVerifier | None = None,
        config: AppConfig | None = None,
    ) -> None:
        self.config = config or load_config()
        self.llm_client = llm_client or GroqLLMClient(config=self.config)
        self.retriever = retriever
        self.verifier = verifier or EvidenceVerifier(
            llm_client=self.llm_client, config=self.config
        )

    def answer_ticket(
        self,
        *,
        ticket_id: str,
        subject: str,
        body: str,
        sentiment: str = "NEUTRAL",
    ) -> RagResult:
        top_k = int(self.config.rag.get("top_k", 5))
        score_threshold = float(self.config.rag.get("retrieval_score_threshold", 0.35))

        query = f"{subject}\n{body}"
        chunks = self.retriever.search(query, top_k=top_k)

        # Grounding Gate 1: retrieval threshold
        if not chunks or chunks[0].score < score_threshold:
            return RagResult(
                ticket_id=ticket_id,
                status="ESCALATE_MODERATE",
                retrieved_chunks=chunks,
                escalate_reason="LOW_RETRIEVAL_SCORE",
            )

        context_block = "\n\n".join(
            f"[{ch.doc_id}] ({ch.title}): {ch.text}" for ch in chunks
        )
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": RAG_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    f"Customer Sentiment: {sentiment}\n"
                    f"Subject: {subject}\n"
                    f"Body: {body}\n\n"
                    f"Documentation Chunks:\n{context_block}"
                ),
            },
        ]

        try:
            gen, _ = self.llm_client.call_structured(
                component="rag_answer",
                messages=messages,
                response_model=RagAnswerLLMOutput,
            )
        except MalformedLLMOutputError:
            return RagResult(
                ticket_id=ticket_id,
                status="ESCALATE_MODERATE",
                retrieved_chunks=chunks,
                escalate_reason="MALFORMED_RAG_OUTPUT",
            )

        retrieved_ids = {ch.doc_id for ch in chunks}
        valid_cites = [cid for cid in gen.cited_doc_ids if cid in retrieved_ids]

        # Grounding Gate 2: unanswerable or uncited
        if gen.unanswerable or len(valid_cites) == 0 or not gen.answer.strip():
            return RagResult(
                ticket_id=ticket_id,
                status="ESCALATE_MODERATE",
                retrieved_chunks=chunks,
                escalate_reason="GROUNDING_FAIL",
            )

        # Claim-Evidence Verification Gate (Section 7.2.1)
        cited_chunks = [ch for ch in chunks if ch.doc_id in set(valid_cites)]
        sources = [
            SourceEvidenceInput(source_type="DOC", source_ref=ch.doc_id, text=ch.text)
            for ch in cited_chunks
        ]
        report = self.verifier.verify_sources(candidate_text=gen.answer, sources=sources)
        if not report.all_verified:
            return RagResult(
                ticket_id=ticket_id,
                status="ESCALATE_MODERATE",
                answer=gen.answer,
                cited_doc_ids=valid_cites,
                retrieved_chunks=chunks,
                evidence_report=report,
                escalate_reason="EVIDENCE_NOT_VERIFIED",
            )

        return RagResult(
            ticket_id=ticket_id,
            status="RESOLVED_AUTO_RAG",
            answer=gen.answer,
            cited_doc_ids=valid_cites,
            retrieved_chunks=chunks,
            evidence_report=report,
        )
