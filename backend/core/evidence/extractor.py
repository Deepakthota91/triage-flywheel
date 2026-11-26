from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from backend.config import AppConfig, load_config
from backend.core.evidence.overlap import evaluate_claim
from backend.core.evidence.schemas import (
    EvidenceReport,
    SourceClaimsLLMOutput,
    SourceEvidenceInput,
    VerifiedClaim,
)
from backend.db.models import Claim
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

VERIFIER_SYSTEM_PROMPT = """You are a strict evidence verifier. Respond with valid JSON.
Given ONE source document/output and a candidate answer or hypothesis, extract 3 to 8
self-contained factual claims supported or discussed by THIS source ONLY.
Rules:
- Never use information from outside this single source.
- For each claim, provide an EXACT verbatim quote copied from the source text.
- If no quote supports the claim, set evidence_quote to "No direct evidence found",
  support_status to "weak", and confidence to "low".
- Return JSON matching:
  {"claims": [{"claim_text": "...", "evidence_quote": "...",
               "support_status": "supported|weak", "confidence": "high|medium|low"}]}"""


def can_auto_resolve(claims: list[VerifiedClaim]) -> bool:
    """Section 7.2.1 auto-resolve gate: non-empty and all claims VERIFIED."""
    return len(claims) > 0 and all(c.status == "VERIFIED" for c in claims)


def detect_telemetry_conflict(
    past_claims: list[VerifiedClaim],
    live_claims: list[VerifiedClaim],
) -> tuple[bool, str | None]:
    """If past-ticket evidence conflicts with live telemetry, live telemetry wins."""
    if not past_claims or not live_claims:
        return False, None
    past_text = " ".join(c.claim_text.lower() for c in past_claims)
    live_text = " ".join(c.claim_text.lower() for c in live_claims)
    domains = (
        "orders-db",
        "checkout-service",
        "auth-service",
        "edge-proxy",
        "payment-worker",
        "redis-cache",
    )
    past_domains = {d for d in domains if d in past_text}
    live_domains = {d for d in domains if d in live_text}
    if past_domains and live_domains and past_domains.isdisjoint(live_domains):
        return (
            True,
            f"Conflict: past evidence pointed to {sorted(past_domains)} "
            f"while live telemetry shows {sorted(live_domains)}; live telemetry wins.",
        )
    return False, None


class EvidenceVerifier:
    """Section 7.2.1 Claim–Evidence Layer (cross-family verifier)."""

    def __init__(
        self,
        llm_client: GroqLLMClient | None = None,
        config: AppConfig | None = None,
    ) -> None:
        self.config = config or load_config()
        self.llm_client = llm_client or GroqLLMClient(config=self.config)

    def verify_sources(
        self,
        candidate_text: str,
        sources: list[SourceEvidenceInput],
    ) -> EvidenceReport:
        min_overlap = float(self.config.evidence.get("min_quote_overlap_ratio", 0.60))
        max_claims = int(self.config.evidence.get("max_claims_per_source", 8))

        verified_claims: list[VerifiedClaim] = []
        seen_keys: set[tuple[str, str]] = set()
        seen_quotes: set[str] = set()

        for src in sources:
            messages: list[dict[str, Any]] = [
                {"role": "system", "content": VERIFIER_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": (
                        f"Source Ref: {src.source_ref} ({src.source_type})\n"
                        f"Source Text:\n{src.text}\n\n"
                        f"Candidate Answer/Diagnosis:\n{candidate_text}"
                    ),
                },
            ]
            try:
                raw_out, _ = self.llm_client.call_structured(
                    component="rag_verifier",
                    messages=messages,
                    response_model=SourceClaimsLLMOutput,
                )
            except MalformedLLMOutputError:
                verified_claims.append(
                    VerifiedClaim(
                        source_type=src.source_type,
                        source_ref=src.source_ref,
                        claim_text="Verifier output malformed; source could not be verified.",
                        evidence_quote="No direct evidence found",
                        overlap_ratio=0.0,
                        status="UNVERIFIED",
                        confidence="low",
                    )
                )
                continue

            for raw_claim in raw_out.claims[:max_claims]:
                dedup_key = (raw_claim.claim_text.strip().lower(), src.source_ref)
                norm_quote = raw_claim.evidence_quote.strip().lower()
                # No cross-attribution: same quote cannot be counted across multiple sources
                if dedup_key in seen_keys or (
                    norm_quote != "no direct evidence found" and norm_quote in seen_quotes
                ):
                    continue
                seen_keys.add(dedup_key)
                if norm_quote != "no direct evidence found":
                    seen_quotes.add(norm_quote)

                vc = evaluate_claim(
                    claim_text=raw_claim.claim_text,
                    evidence_quote=raw_claim.evidence_quote,
                    support_status=raw_claim.support_status,
                    confidence=raw_claim.confidence,
                    source_type=src.source_type,
                    source_ref=src.source_ref,
                    source_text=src.text,
                    min_overlap=min_overlap,
                )
                verified_claims.append(vc)

        past_claims = [c for c in verified_claims if c.source_type == "PAST_RESOLUTION"]
        live_claims = [c for c in verified_claims if c.source_type in {"LOG", "METRIC", "DEPLOY"}]
        conflict, conflict_note = detect_telemetry_conflict(past_claims, live_claims)

        return EvidenceReport(
            claims=verified_claims,
            all_verified=can_auto_resolve(verified_claims),
            fabricated_count=sum(1 for c in verified_claims if c.status == "FABRICATED_SUSPECT"),
            conflict_detected=conflict,
            conflict_note=conflict_note,
        )

    @staticmethod
    def persist_claims(
        session: Session,
        ticket_id: str,
        claims: list[VerifiedClaim],
        run_id: str | None = None,
    ) -> None:
        for c in claims:
            session.add(
                Claim(
                    ticket_id=ticket_id,
                    run_id=run_id,
                    source_type=c.source_type,
                    source_ref=c.source_ref,
                    claim_text=c.claim_text,
                    evidence_quote=c.evidence_quote,
                    overlap_ratio=c.overlap_ratio,
                    status=c.status,
                    confidence=c.confidence,
                )
            )
        session.commit()
