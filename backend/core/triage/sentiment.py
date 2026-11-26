from __future__ import annotations

from functools import lru_cache

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from backend.core.triage.schemas import SentimentLabel


@lru_cache(maxsize=1)
def _get_analyzer() -> SentimentIntensityAnalyzer:
    return SentimentIntensityAnalyzer()


def compute_vader_compound(text: str) -> float:
    """Compute deterministic offline VADER compound sentiment score in [-1, 1]."""
    scores = _get_analyzer().polarity_scores(text)
    return float(scores["compound"])


def reconcile_sentiment(
    llm_sentiment: SentimentLabel,
    vader_compound: float,
    negative_threshold: float = -0.6,
) -> tuple[SentimentLabel, bool]:
    """VADER backstop: only overrides toward NEGATIVE, never toward POSITIVE."""
    if llm_sentiment in {"NEUTRAL", "POSITIVE"} and vader_compound <= negative_threshold:
        return "NEGATIVE", True
    return llm_sentiment, False
