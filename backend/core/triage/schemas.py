from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

SLAClass = Literal["BRONZE", "SILVER", "GOLD", "PLATINUM"]
FaultType = Literal["HARDWARE", "THIRD_PARTY", "SOFTWARE", "CONFIG", "UNKNOWN"]
SentimentLabel = Literal["NEGATIVE", "NEUTRAL", "POSITIVE"]
TierLabel = Literal["LOW", "MODERATE", "HARD"]


class TriageInput(BaseModel):
    id: str
    customer_id: str
    subject: str
    body: str
    channel: str = "web"
    created_at: str
    sla_class: SLAClass
    is_repeat_contact: bool = False


class TriageLLMOutput(BaseModel):
    intent: str
    urgency: int = Field(ge=1, le=5)
    sla_class: SLAClass
    fault_type: FaultType
    sentiment: SentimentLabel
    frustration: float = Field(ge=0.0, le=1.0)
    signals: list[str]
    tier: TierLabel
    confidence: float = Field(ge=0.0, le=1.0)
    rationale: str


class TriageResult(BaseModel):
    ticket_id: str
    model: str
    intent: str
    urgency: int
    sla_class: SLAClass
    fault_type: FaultType
    sentiment: SentimentLabel
    frustration: float
    sentiment_backstop: float
    sentiment_disagreement: bool
    signals: list[str]
    tier: TierLabel
    confidence: float
    rationale: str
    repeat_frustrated: bool
    applied_overrides: list[str]
    from_cache: bool = False
