from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ClaimStatus = Literal["VERIFIED", "UNVERIFIED", "FABRICATED_SUSPECT"]
SupportStatus = Literal["supported", "weak"]
ClaimConfidence = Literal["high", "medium", "low"]


class SourceEvidenceInput(BaseModel):
    source_type: str  # DOC | LOG | METRIC | DEPLOY | PAST_RESOLUTION
    source_ref: str
    text: str


class RawClaimLLM(BaseModel):
    claim_text: str
    evidence_quote: str
    support_status: SupportStatus
    confidence: ClaimConfidence


class SourceClaimsLLMOutput(BaseModel):
    claims: list[RawClaimLLM] = Field(default_factory=list)


class VerifiedClaim(BaseModel):
    source_type: str
    source_ref: str
    claim_text: str
    evidence_quote: str
    overlap_ratio: float = Field(ge=0.0, le=1.0)
    status: ClaimStatus
    confidence: ClaimConfidence
    keyword_fallback_used: bool = False


class EvidenceReport(BaseModel):
    claims: list[VerifiedClaim]
    all_verified: bool
    fabricated_count: int
    conflict_detected: bool = False
    conflict_note: str | None = None
