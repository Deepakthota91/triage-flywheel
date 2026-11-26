from __future__ import annotations

import json
import os
import random
import threading
import time
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any, TypeVar

import yaml
from groq import Groq
from pydantic import BaseModel, ValidationError

from backend.config import AppConfig, find_repo_root, load_config
from backend.llm.cache import RecordReplayCache, compute_request_hash

T = TypeVar("T", bound=BaseModel)


class CapabilityError(RuntimeError):
    """Raised when a configured model lacks required component capabilities."""


class MalformedLLMOutputError(RuntimeError):
    """Raised after exhausting retries on invalid structured LLM output."""


class ModelCapabilities(BaseModel):
    strict_json_schema: bool = False
    json_object_only: bool = True
    tool_use: bool = False
    parallel_tools: bool = False
    honors_temperature: bool = True


@dataclass(frozen=True)
class LLMCallRecord:
    component: str
    model: str
    prompt_hash: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    cost_usd: float
    from_cache: bool


@dataclass(frozen=True)
class ToolCallResult:
    content: str | None
    tool_calls: list[dict[str, Any]]
    record: LLMCallRecord


COMPONENT_REQUIREMENTS: dict[str, set[str]] = {
    "triage": {"json"},
    "rag_answer": {"json"},
    "rag_verifier": {"json"},
    "agent_loop": {"json", "tool_use"},
    "escalation_packet": {"json"},
    "runbook_drafter": {"json"},
    "context_judge": {"json"},
}


def load_capabilities(path: Path | None = None) -> dict[str, ModelCapabilities]:
    cap_path = path or (Path(__file__).resolve().parent / "capabilities.yaml")
    with cap_path.open("r", encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}
    models_raw = raw.get("models", {})
    return {name: ModelCapabilities.model_validate(spec) for name, spec in models_raw.items()}


class TokenBucketRateLimiter:
    """Simple sliding-window per-minute token budget limiter."""

    def __init__(self, tokens_per_minute: int) -> None:
        self.tokens_per_minute = tokens_per_minute
        self._lock = threading.Lock()
        self._events: deque[tuple[float, int]] = deque()

    def record_and_throttle(self, tokens: int) -> None:
        if self.tokens_per_minute <= 0:
            return
        with self._lock:
            now = time.monotonic()
            cutoff = now - 60.0
            while self._events and self._events[0][0] < cutoff:
                self._events.popleft()
            used = sum(t for _, t in self._events)
            if used + tokens > self.tokens_per_minute and self._events:
                sleep_for = max(0.0, 60.0 - (now - self._events[0][0]))
                if sleep_for > 0:
                    time.sleep(min(sleep_for, 5.0))
            self._events.append((time.monotonic(), tokens))


class GroqLLMClient:
    """Thin wrapper over the official Groq SDK enforcing Section 6.3 rules."""

    def __init__(
        self,
        config: AppConfig | None = None,
        capabilities: dict[str, ModelCapabilities] | None = None,
        sdk_client: Any | None = None,
        call_sink: list[LLMCallRecord] | None = None,
    ) -> None:
        self.config = config or load_config()
        self.capabilities = capabilities or load_capabilities()
        self._sdk_client = sdk_client
        self._semaphore = threading.Semaphore(self.config.llm.max_concurrency)
        self._rate_limiter = TokenBucketRateLimiter(self.config.llm.tokens_per_minute_budget)
        cache_dir = Path(self.config.llm.cache_dir)
        if not cache_dir.is_absolute():
            cache_dir = find_repo_root() / cache_dir
        self.cache = RecordReplayCache(cache_dir=cache_dir, mode=self.config.llm.cache_mode)
        self.call_sink: list[LLMCallRecord] = call_sink if call_sink is not None else []
        self.validate_startup_capabilities()

    def validate_startup_capabilities(self) -> None:
        for component, reqs in COMPONENT_REQUIREMENTS.items():
            model_id = self.config.models.get(component)
            if not model_id:
                raise CapabilityError(f"Missing model assignment for component '{component}'")
            caps = self.capabilities.get(model_id)
            if not caps:
                raise CapabilityError(
                    f"Model '{model_id}' for '{component}' not found in capabilities.yaml"
                )
            if "json" in reqs and not (caps.strict_json_schema or caps.json_object_only):
                raise CapabilityError(
                    f"Model '{model_id}' lacks JSON output support for '{component}'"
                )
            if "tool_use" in reqs and not caps.tool_use:
                raise CapabilityError(
                    f"Model '{model_id}' lacks tool_use support for '{component}'"
                )

    def _get_sdk(self) -> Any:
        if self._sdk_client is None:
            api_key = os.getenv("GROQ_API_KEY")
            if not api_key:
                raise RuntimeError("GROQ_API_KEY is not set for live Groq API call")
            self._sdk_client = Groq(api_key=api_key)
        return self._sdk_client

    def _compute_cost(self, model: str, prompt_tokens: int, completion_tokens: int) -> float:
        pricing = self.config.pricing_per_1m_tokens.get(model)
        if not pricing:
            return 0.0
        return (prompt_tokens * pricing.input + completion_tokens * pricing.output) / 1_000_000.0

    def _invoke_with_retry(self, payload: dict[str, Any]) -> tuple[dict[str, Any], int, bool]:
        req_hash = compute_request_hash(payload)
        cached = self.cache.get(req_hash)
        if cached is not None:
            return cached, 0, True

        if (
            self.cache.mode == "replay"
            and self._sdk_client is None
            and not os.getenv("GROQ_API_KEY")
        ):
            raise RuntimeError(
                f"Cache miss in replay mode for hash {req_hash[:12]} and no live GROQ_API_KEY set"
            )

        client = self._get_sdk()
        max_attempts = self.config.llm.max_retries + 1
        last_exc: Exception | None = None
        for attempt in range(max_attempts):
            try:
                with self._semaphore:
                    t0 = time.perf_counter()
                    resp = client.chat.completions.create(**payload)
                    latency_ms = int((time.perf_counter() - t0) * 1000)
                raw_dict = resp.model_dump() if hasattr(resp, "model_dump") else dict(resp)
                self.cache.put(req_hash, raw_dict)
                return raw_dict, latency_ms, False
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if attempt + 1 >= max_attempts:
                    break
                delay = self.config.llm.backoff_base_seconds * (2**attempt) + random.uniform(0, 0.2)
                time.sleep(delay)
        raise RuntimeError(
            f"Groq API call failed after {max_attempts} attempts: {last_exc}"
        ) from last_exc

    @staticmethod
    def _ensure_json_word(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        joined = " ".join(str(m.get("content", "")) for m in messages).lower()
        if "json" in joined:
            return messages
        patched = [dict(m) for m in messages]
        if patched and patched[0].get("role") == "system":
            patched[0]["content"] = f"{patched[0]['content']}\nRespond with valid JSON."
        else:
            patched.insert(0, {"role": "system", "content": "Respond with valid JSON."})
        return patched

    @staticmethod
    def _enforce_strict_schema(node: Any) -> Any:
        if isinstance(node, dict):
            result = {k: GroqLLMClient._enforce_strict_schema(v) for k, v in node.items()}
            if result.get("type") == "object" or "properties" in result:
                result.setdefault("additionalProperties", False)
            if "properties" in result and isinstance(result["properties"], dict):
                result["required"] = list(result["properties"].keys())
            return result
        if isinstance(node, list):
            return [GroqLLMClient._enforce_strict_schema(item) for item in node]
        return node

    def _build_response_format(self, model_id: str, response_model: type[T]) -> dict[str, Any]:
        caps = self.capabilities[model_id]
        if caps.strict_json_schema:
            strict_schema = self._enforce_strict_schema(response_model.model_json_schema())
            return {
                "type": "json_schema",
                "json_schema": {
                    "name": response_model.__name__,
                    "strict": True,
                    "schema": strict_schema,
                },
            }
        return {"type": "json_object"}

    def _record_usage(
        self,
        component: str,
        model_id: str,
        payload: dict[str, Any],
        raw_dict: dict[str, Any],
        latency_ms: int,
        from_cache: bool,
    ) -> LLMCallRecord:
        usage = raw_dict.get("usage") or {}
        prompt_tokens = int(usage.get("prompt_tokens", 0))
        completion_tokens = int(usage.get("completion_tokens", 0))
        if not from_cache:
            self._rate_limiter.record_and_throttle(prompt_tokens + completion_tokens)
        rec = LLMCallRecord(
            component=component,
            model=model_id,
            prompt_hash=compute_request_hash(payload),
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            latency_ms=latency_ms,
            cost_usd=self._compute_cost(model_id, prompt_tokens, completion_tokens),
            from_cache=from_cache,
        )
        self.call_sink.append(rec)
        return rec

    def call_structured(
        self,
        component: str,
        messages: list[dict[str, Any]],
        response_model: type[T],
        tools: list[dict[str, Any]] | None = None,
    ) -> tuple[T, LLMCallRecord]:
        """Structured output call (Groq Rule 2: never combine with tools)."""
        if tools is not None:
            raise ValueError("Groq Rule 2 violation: cannot combine structured outputs and tools")

        model_id = self.config.models[component]
        caps = self.capabilities[model_id]
        response_format = self._build_response_format(model_id, response_model)
        current_messages = (
            self._ensure_json_word(messages)
            if response_format["type"] == "json_object"
            else [dict(m) for m in messages]
        )

        last_err: str = ""
        for _attempt in range(self.config.llm.max_retries + 1):
            payload: dict[str, Any] = {
                "model": model_id,
                "messages": current_messages,
                "response_format": response_format,
            }
            if caps.honors_temperature:
                payload["temperature"] = self.config.llm.temperature

            raw_dict, latency_ms, from_cache = self._invoke_with_retry(payload)
            rec = self._record_usage(component, model_id, payload, raw_dict, latency_ms, from_cache)
            content = raw_dict["choices"][0]["message"].get("content") or ""
            try:
                parsed = response_model.model_validate_json(content)
                return parsed, rec
            except (ValidationError, json.JSONDecodeError) as exc:
                last_err = str(exc)
                current_messages = [
                    *current_messages,
                    {"role": "assistant", "content": content},
                    {
                        "role": "user",
                        "content": (
                            f"Your previous JSON output failed validation: {last_err}. "
                            "Return valid JSON matching the schema."
                        ),
                    },
                ]

        raise MalformedLLMOutputError(
            f"Component '{component}' failed schema validation after retries: {last_err}"
        )

    def call_tools(
        self,
        component: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> ToolCallResult:
        """Tool-calling step without response_format (Groq Rule 2)."""
        model_id = self.config.models[component]
        caps = self.capabilities[model_id]
        if not caps.tool_use:
            raise CapabilityError(f"Model '{model_id}' does not support tool_use")

        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [dict(m) for m in messages],
            "tools": tools,
            "tool_choice": "auto",
        }
        if caps.honors_temperature:
            payload["temperature"] = self.config.llm.temperature

        raw_dict, latency_ms, from_cache = self._invoke_with_retry(payload)
        rec = self._record_usage(component, model_id, payload, raw_dict, latency_ms, from_cache)
        msg = raw_dict["choices"][0]["message"]
        tool_calls = msg.get("tool_calls") or []
        return ToolCallResult(
            content=msg.get("content"),
            tool_calls=list(tool_calls),
            record=rec,
        )
