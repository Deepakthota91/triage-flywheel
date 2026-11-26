from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException

from mock_telemetry.scenarios import (
    DEPENDENCY_GRAPH,
    SCENARIOS,
    SERVICES,
    get_service_deploys_data,
    get_service_health_data,
    get_service_logs_data,
    get_service_metrics_data,
)

app = FastAPI(title="mock-telemetry", version="0.1.0")


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "service": "mock_telemetry"}


@app.get("/services")
def list_services() -> dict[str, list[str]]:
    return {"services": SERVICES}


@app.get("/scenarios")
def list_scenarios() -> dict[str, list[dict[str, str]]]:
    return {
        "scenarios": [
            {
                "scenario_id": s.scenario_id,
                "title": s.title,
                "fault_type": s.fault_type,
                "expected_tier": s.expected_tier,
                "family_status": s.family_status,
            }
            for s in SCENARIOS.values()
        ]
    }


@app.get("/services/{service}/health")
def service_health(service: str, scenario: str | None = None) -> dict[str, Any]:
    try:
        return get_service_health_data(service, scenario)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/services/{service}/metrics")
def service_metrics(
    service: str, metric: str = "error_rate", window: str = "15m", scenario: str | None = None
) -> dict[str, Any]:
    try:
        return get_service_metrics_data(service, metric, window, scenario)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/services/{service}/logs")
def service_logs(
    service: str, query: str = "", window: str = "15m", scenario: str | None = None
) -> dict[str, Any]:
    try:
        return get_service_logs_data(service, query, window, scenario)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/services/{service}/deploys")
def service_deploys(service: str, scenario: str | None = None) -> dict[str, Any]:
    try:
        return get_service_deploys_data(service, scenario)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/services/{service}/dependencies")
def service_dependencies(service: str) -> dict[str, Any]:
    if service not in DEPENDENCY_GRAPH:
        raise HTTPException(status_code=404, detail=f"Unknown service: {service}")
    return {"service": service, **DEPENDENCY_GRAPH[service]}
