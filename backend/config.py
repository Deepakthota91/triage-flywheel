from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel


class ModelPricing(BaseModel):
    input: float
    output: float


class LLMConfig(BaseModel):
    temperature: float = 0.0
    max_retries: int = 2
    backoff_base_seconds: float = 0.5
    max_concurrency: int = 4
    tokens_per_minute_budget: int = 120000
    cache_dir: str = "tests/fixtures/llm_cache"
    cache_mode: str = "replay"


class AppConfig(BaseModel):
    seed: int = 42
    api: dict[str, str]
    models: dict[str, str]
    pricing_per_1m_tokens: dict[str, ModelPricing]
    llm: LLMConfig
    triage: dict[str, Any]
    rag: dict[str, Any]
    evidence: dict[str, Any]
    agent: dict[str, Any]
    flywheel: dict[str, Any]
    eval: dict[str, Any]


def find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in [here.parent, *here.parents]:
        if (parent / "config.yaml").exists():
            return parent
    return Path.cwd()


@lru_cache(maxsize=1)
def load_config(config_path: str | None = None) -> AppConfig:
    path = Path(config_path) if config_path else find_repo_root() / "config.yaml"
    with path.open("r", encoding="utf-8") as f:
        raw = yaml.safe_load(f)
    cfg = AppConfig.model_validate(raw)
    env_cache_mode = os.getenv("LLM_CACHE_MODE")
    if env_cache_mode:
        cfg.llm.cache_mode = env_cache_mode
    return cfg
