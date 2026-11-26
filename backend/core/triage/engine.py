from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from backend.config import AppConfig, load_config
from backend.core.triage.overrides import apply_routing_overrides
from backend.core.triage.schemas import TriageInput, TriageLLMOutput, TriageResult
from backend.core.triage.sentiment import compute_vader_compound, reconcile_sentiment
from backend.db.models import Customer, SentimentEvent, Ticket, TriageDecision
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

TRIAGE_SYSTEM_PROMPT = """You are an enterprise incident triage classifier.
Classify the incoming support ticket into a strict JSON object with:
- intent: concise snake_case intent identifier
- urgency: integer 1 (low) to 5 (critical)
- sla_class: exact SLA class provided in the ticket
- fault_type: one of HARDWARE, THIRD_PARTY, SOFTWARE, CONFIG, UNKNOWN
- sentiment: NEGATIVE, NEUTRAL, or POSITIVE
- frustration: float 0.0 to 1.0
- signals: list of short diagnostic keywords/signals found
- tier: LOW, MODERATE, or HARD
- confidence: float 0.0 to 1.0
- rationale: 1-2 sentence explanation

Tier definitions:
- LOW: documentation, how-to, billing/invoice, API key rotation, SAML/MFA/webhook/pagination.
- MODERATE: service-level software or config incidents (bad deploy, 500s, DB pool, expired TLS,
  queue backlog, OOM, DNS, rate limits, Redis evictions, JWT clock skew) needing telemetry/logs.
- HARD: HARDWARE faults (NVMe/RAID, NIC link flap), THIRD_PARTY outages (Stripe), or production
  outages, data loss, split-brain, or security breaches.

Sentiment rules:
- Judge frustration from the customer's TONE about the situation, ignoring neutral technical
  vocabulary like "error", "failed", or "down".
- Detect sarcasm (e.g. "Oh great, totally love losing orders") as NEGATIVE with high frustration.
- Polite or appreciative requests (e.g. "thanks for the great product", "Kindly requesting
  urgent help... Thank you!") are POSITIVE with low frustration, even if urgency is 5.
- Complaints about hurting users, losing transactions, or unacceptable outages are NEGATIVE."""


class TriageEngine:
    """F1 Triage Engine: LLM classification + VADER backstop + deterministic overrides."""

    def __init__(
        self,
        llm_client: GroqLLMClient | None = None,
        config: AppConfig | None = None,
    ) -> None:
        self.config = config or load_config()
        self.llm_client = llm_client or GroqLLMClient(config=self.config)

    def classify(self, ticket: TriageInput) -> TriageResult:
        vader_compound = compute_vader_compound(f"{ticket.subject}\n{ticket.body}")
        vader_thresh = float(self.config.triage.get("vader_negative_threshold", -0.6))
        model_id = self.config.models["triage"]

        messages: list[dict[str, Any]] = [
            {"role": "system", "content": TRIAGE_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    f"Ticket ID: {ticket.id}\n"
                    f"SLA Class: {ticket.sla_class}\n"
                    f"Channel: {ticket.channel}\n"
                    f"Repeat Contact: {ticket.is_repeat_contact}\n"
                    f"Subject: {ticket.subject}\n"
                    f"Body: {ticket.body}"
                ),
            },
        ]

        try:
            llm_out, rec = self.llm_client.call_structured(
                component="triage",
                messages=messages,
                response_model=TriageLLMOutput,
            )
            from_cache = rec.from_cache
        except MalformedLLMOutputError:
            # Section 14 Rule 7: fail safe = escalate to human
            llm_out = TriageLLMOutput(
                intent="unknown_malformed_triage",
                urgency=4,
                sla_class=ticket.sla_class,
                fault_type="UNKNOWN",
                sentiment="NEGATIVE" if vader_compound <= vader_thresh else "NEUTRAL",
                frustration=0.5 if vader_compound <= vader_thresh else 0.2,
                signals=["malformed_llm_output_failsafe"],
                tier="HARD",
                confidence=0.0,
                rationale="MALFORMED_MODEL_OUTPUT_FAILSAFE: escalated to HARD.",
            )
            from_cache = False

        final_sentiment, disagreement = reconcile_sentiment(
            llm_out.sentiment, vader_compound, vader_thresh
        )
        final_tier, repeat_frustrated, applied_overrides = apply_routing_overrides(
            llm_output=llm_out,
            ticket=ticket,
            final_sentiment=final_sentiment,
            cfg=self.config,
        )

        return TriageResult(
            ticket_id=ticket.id,
            model=model_id,
            intent=llm_out.intent,
            urgency=llm_out.urgency,
            sla_class=ticket.sla_class,
            fault_type=llm_out.fault_type,
            sentiment=final_sentiment,
            frustration=llm_out.frustration,
            sentiment_backstop=vader_compound,
            sentiment_disagreement=disagreement,
            signals=llm_out.signals,
            tier=final_tier,
            confidence=llm_out.confidence,
            rationale=llm_out.rationale,
            repeat_frustrated=repeat_frustrated,
            applied_overrides=applied_overrides,
            from_cache=from_cache,
        )

    @staticmethod
    def persist(session: Session, ticket: TriageInput, result: TriageResult) -> None:
        if session.get(Customer, ticket.customer_id) is None:
            session.add(
                Customer(
                    id=ticket.customer_id,
                    name=ticket.customer_id,
                    sla_class=ticket.sla_class,
                )
            )
            session.flush()

        db_ticket = session.get(Ticket, ticket.id)
        if db_ticket is None:
            db_ticket = Ticket(
                id=ticket.id,
                customer_id=ticket.customer_id,
                subject=ticket.subject,
                body=ticket.body,
                channel=ticket.channel,
                status="OPEN",
                tier=result.tier,
                repeat_frustrated=result.repeat_frustrated,
            )
            session.add(db_ticket)
        else:
            db_ticket.tier = result.tier
            db_ticket.repeat_frustrated = result.repeat_frustrated

        session.add(
            TriageDecision(
                ticket_id=ticket.id,
                model=result.model,
                intent=result.intent,
                urgency=result.urgency,
                fault_type=result.fault_type,
                sentiment=result.sentiment,
                frustration=result.frustration,
                sentiment_backstop=result.sentiment_backstop,
                sentiment_disagreement=result.sentiment_disagreement,
                tier=result.tier,
                confidence=result.confidence,
                rationale=result.rationale,
                raw_json=result.model_dump(),
            )
        )
        session.add(
            SentimentEvent(
                ticket_id=ticket.id,
                point="INTAKE",
                sentiment=result.sentiment,
                frustration=result.frustration,
            )
        )
        session.commit()
