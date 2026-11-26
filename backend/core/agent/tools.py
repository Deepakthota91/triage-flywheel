from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import httpx
from pydantic import BaseModel, Field

from backend.core.agent.log_filter import filter_logs, sanitize_untrusted_text
from backend.core.rag import HybridRetriever
from mock_telemetry.scenarios import (
    DEPENDENCY_GRAPH,
    get_service_deploys_data,
    get_service_health_data,
    get_service_logs_data,
    get_service_metrics_data,
)

AgentStage = Literal["SCOPE", "DIAGNOSE", "VERIFY", "DRAFT"]

STAGE_TOOLS: dict[AgentStage, set[str]] = {
    "SCOPE": {"get_service_health", "get_dependency_graph", "get_recent_deploys", "ask_client"},
    "DIAGNOSE": {"get_metrics", "get_logs", "search_runbooks", "get_recent_deploys", "ask_client"},
    "VERIFY": {"get_metrics", "get_logs", "get_service_health"},
    "DRAFT": {"search_runbooks"},
}


class SafetyViolationError(RuntimeError):
    """Raised if a non-read-only tool is ever registered or invoked."""


class StageToolViolationError(RuntimeError):
    """Raised when a stage attempts to invoke a tool outside its allowed subset."""


class DuplicateQueryError(RuntimeError):
    """Raised when an identical tool call is repeated within the same run."""


class TelemetryAdapter(Protocol):
    def get_health(self, service: str, scenario_id: str | None = None) -> dict[str, Any]: ...
    def get_metrics(
        self, service: str, metric: str, window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]: ...
    def get_logs(
        self, service: str, query: str = "", window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]: ...
    def get_deploys(self, service: str, scenario_id: str | None = None) -> dict[str, Any]: ...
    def get_dependencies(self, service: str) -> dict[str, Any]: ...


class LocalMockTelemetryAdapter:
    """In-process deterministic adapter backed by mock_telemetry.scenarios."""

    def get_health(self, service: str, scenario_id: str | None = None) -> dict[str, Any]:
        return get_service_health_data(service, scenario_id)

    def get_metrics(
        self, service: str, metric: str, window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]:
        return get_service_metrics_data(service, metric, window, scenario_id)

    def get_logs(
        self, service: str, query: str = "", window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]:
        return get_service_logs_data(service, query, window, scenario_id)

    def get_deploys(self, service: str, scenario_id: str | None = None) -> dict[str, Any]:
        return get_service_deploys_data(service, scenario_id)

    def get_dependencies(self, service: str) -> dict[str, Any]:
        if service not in DEPENDENCY_GRAPH:
            raise KeyError(f"Unknown service: {service}")
        return {"service": service, **DEPENDENCY_GRAPH[service]}


class HttpTelemetryAdapter:
    """HTTP adapter calling the standalone mock_telemetry service."""

    def __init__(self, base_url: str = "http://localhost:8001") -> None:
        self.base_url = base_url.rstrip("/")

    def get_health(self, service: str, scenario_id: str | None = None) -> dict[str, Any]:
        params = {"scenario": scenario_id} if scenario_id else {}
        r = httpx.get(f"{self.base_url}/services/{service}/health", params=params, timeout=5.0)
        r.raise_for_status()
        return dict(r.json())

    def get_metrics(
        self, service: str, metric: str, window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]:
        params: dict[str, str] = {"metric": metric, "window": window}
        if scenario_id:
            params["scenario"] = scenario_id
        r = httpx.get(f"{self.base_url}/services/{service}/metrics", params=params, timeout=5.0)
        r.raise_for_status()
        return dict(r.json())

    def get_logs(
        self, service: str, query: str = "", window: str = "15m", scenario_id: str | None = None
    ) -> dict[str, Any]:
        params: dict[str, str] = {"query": query, "window": window}
        if scenario_id:
            params["scenario"] = scenario_id
        r = httpx.get(f"{self.base_url}/services/{service}/logs", params=params, timeout=5.0)
        r.raise_for_status()
        return dict(r.json())

    def get_deploys(self, service: str, scenario_id: str | None = None) -> dict[str, Any]:
        params = {"scenario": scenario_id} if scenario_id else {}
        r = httpx.get(f"{self.base_url}/services/{service}/deploys", params=params, timeout=5.0)
        r.raise_for_status()
        return dict(r.json())

    def get_dependencies(self, service: str) -> dict[str, Any]:
        r = httpx.get(f"{self.base_url}/services/{service}/dependencies", timeout=5.0)
        r.raise_for_status()
        return dict(r.json())


# Tool argument schemas
class ServiceArg(BaseModel):
    service: str


class MetricsArg(BaseModel):
    service: str
    metric: str = "error_rate"
    window: str = "15m"


class LogsArg(BaseModel):
    service: str
    query: str = ""
    window: str = "15m"


class QueryArg(BaseModel):
    query: str


class AskClientArg(BaseModel):
    question: str = Field(min_length=3)


@dataclass(frozen=True)
class RegisteredTool:
    name: str
    description: str
    args_schema: type[BaseModel]
    handler: Callable[[dict[str, Any]], dict[str, Any]]
    read_only: bool = True


class ReadOnlyToolRegistry:
    """Enforces read_only=True at registration, stage subsets, schema validation, and dedup."""

    def __init__(self) -> None:
        self._tools: dict[str, RegisteredTool] = {}

    def register(self, tool: RegisteredTool) -> None:
        if not tool.read_only:
            raise SafetyViolationError(
                f"Refusing to register non-read-only tool '{tool.name}' (G4 invariant)"
            )
        self._tools[tool.name] = tool

    @property
    def tool_names(self) -> list[str]:
        return sorted(self._tools.keys())

    def openai_schemas_for_stage(self, stage: AgentStage) -> list[dict[str, Any]]:
        allowed = STAGE_TOOLS[stage]
        schemas: list[dict[str, Any]] = []
        for name in sorted(allowed):
            tool = self._tools.get(name)
            if tool is None:
                continue
            schemas.append(
                {
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": tool.args_schema.model_json_schema(),
                    },
                }
            )
        return schemas

    def execute(
        self,
        *,
        stage: AgentStage,
        tool_name: str,
        raw_args: dict[str, Any],
        seen_queries: set[str],
    ) -> dict[str, Any]:
        if tool_name not in self._tools:
            raise KeyError(f"Unknown tool '{tool_name}'")
        tool = self._tools[tool_name]
        if not tool.read_only:
            raise SafetyViolationError(f"Tool '{tool_name}' is not read-only")
        if tool_name not in STAGE_TOOLS[stage]:
            raise StageToolViolationError(
                f"Tool '{tool_name}' is not permitted in stage '{stage}'"
            )

        validated = tool.args_schema.model_validate(raw_args)
        args_dict = validated.model_dump()
        dedup_key = f"{tool_name}:{json.dumps(args_dict, sort_keys=True)}"
        if dedup_key in seen_queries:
            raise DuplicateQueryError(f"Duplicate tool call blocked: {dedup_key}")
        seen_queries.add(dedup_key)

        result = tool.handler(args_dict)
        # Sanitize string outputs to guard against prompt injection in logs/telemetry
        sanitized_json = sanitize_untrusted_text(json.dumps(result, ensure_ascii=True))
        out: dict[str, Any] = json.loads(sanitized_json)
        return out


def build_default_tool_registry(
    adapter: TelemetryAdapter,
    scenario_id: str | None,
    ticket_keywords: list[str],
    runbook_retriever: HybridRetriever | None = None,
    max_log_lines: int = 300,
) -> ReadOnlyToolRegistry:
    registry = ReadOnlyToolRegistry()

    registry.register(
        RegisteredTool(
            name="get_service_health",
            description="Get current health status, error rate, and active alerts for a service.",
            args_schema=ServiceArg,
            handler=lambda a: adapter.get_health(a["service"], scenario_id=scenario_id),
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="get_metrics",
            description=(
                "Get time-series metrics (error_rate, latency_ms, db_connections_used, "
                "queue_depth, memory_pct, disk_used_pct, http_429_count, "
                "evicted_keys_per_sec, jwt_reject_rate, tls_handshake_failures, "
                "dns_errors) for a service."
            ),
            args_schema=MetricsArg,
            handler=lambda a: adapter.get_metrics(
                a["service"], a["metric"], a["window"], scenario_id=scenario_id
            ),
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="get_logs",
            description="Get deterministically filtered log lines for a service.",
            args_schema=LogsArg,
            handler=lambda a: {
                "service": a["service"],
                "lines": filter_logs(
                    adapter.get_logs(
                        a["service"], a["query"], a["window"], scenario_id=scenario_id
                    ).get("lines", []),
                    ticket_keywords=ticket_keywords,
                    max_log_lines=max_log_lines,
                ),
            },
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="get_recent_deploys",
            description="Get recent deployment history for a service.",
            args_schema=ServiceArg,
            handler=lambda a: adapter.get_deploys(a["service"], scenario_id=scenario_id),
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="get_dependency_graph",
            description="Get upstream and downstream service dependencies.",
            args_schema=ServiceArg,
            handler=lambda a: adapter.get_dependencies(a["service"]),
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="search_runbooks",
            description="Search existing approved runbooks and diagnostic docs.",
            args_schema=QueryArg,
            handler=lambda a: {
                "hits": [
                    {"doc_id": h.doc_id, "title": h.title, "text": h.text, "score": h.score}
                    for h in (
                        runbook_retriever.search(a["query"], top_k=3)
                        if runbook_retriever
                        else []
                    )
                ]
            },
            read_only=True,
        )
    )
    registry.register(
        RegisteredTool(
            name="ask_client",
            description="Ask the customer one structured verification question (pauses loop).",
            args_schema=AskClientArg,
            handler=lambda a: {"question_queued": a["question"], "status": "AWAITING_CLIENT"},
            read_only=True,
        )
    )
    return registry
