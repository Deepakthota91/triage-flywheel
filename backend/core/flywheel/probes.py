from __future__ import annotations

from typing import Any

from backend.core.agent.tools import LocalMockTelemetryAdapter, TelemetryAdapter


def validate_resolution_effect(
    *,
    services: list[str],
    adapter: TelemetryAdapter | None = None,
    scenario_id: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """Run read-only health probes on affected services to label EFFECTIVE vs INEFFECTIVE."""
    if not services:
        return "UNKNOWN", {"reason": "no_services_provided"}

    tel = adapter or LocalMockTelemetryAdapter()
    results: dict[str, Any] = {}
    all_healthy = True

    for svc in services:
        try:
            health = tel.get_health(svc, scenario_id=scenario_id)
        except Exception as exc:  # noqa: BLE001
            results[svc] = {"error": str(exc)}
            all_healthy = False
            continue

        is_ok = (
            health.get("status") == "healthy"
            and float(health.get("error_rate", 1.0)) < 0.05
            and len(health.get("active_alerts", [])) == 0
        )
        results[svc] = health
        if not is_ok:
            all_healthy = False

    return ("EFFECTIVE" if all_healthy else "INEFFECTIVE"), results
