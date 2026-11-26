from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.config import find_repo_root
from eval.seed_data import seed_all
from mock_telemetry.main import app as telemetry_app
from mock_telemetry.scenarios import DEPENDENCY_GRAPH, SCENARIOS, SERVICES


def test_mock_telemetry_world_and_endpoints() -> None:
    assert len(SERVICES) >= 8
    assert len(SCENARIOS) >= 12
    assert any(s.fault_type == "HARDWARE" for s in SCENARIOS.values())
    assert any(s.fault_type == "THIRD_PARTY" for s in SCENARIOS.values())
    for svc in SERVICES:
        assert svc in DEPENDENCY_GRAPH

    client = TestClient(telemetry_app)
    r_svcs = client.get("/services")
    assert r_svcs.status_code == 200
    assert len(r_svcs.json()["services"]) == len(SERVICES)

    r_scen = client.get("/scenarios")
    assert r_scen.status_code == 200
    assert len(r_scen.json()["scenarios"]) == len(SCENARIOS)

    r_health = client.get("/services/checkout-service/health?scenario=bad_deploy_checkout")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "degraded"

    r_logs = client.get("/services/checkout-service/logs?scenario=bad_deploy_checkout")
    assert r_logs.status_code == 200
    assert any("TaxCalculator.compute" in ln for ln in r_logs.json()["lines"])

    r_deps = client.get("/services/checkout-service/dependencies")
    assert r_deps.status_code == 200
    assert "orders-db" in r_deps.json()["downstream"]


def test_seed_script_produces_identical_data_twice(tmp_path: Path) -> None:
    dir_a = tmp_path / "run_a"
    dir_b = tmp_path / "run_b"
    seed_all(root=dir_a)
    seed_all(root=dir_b)

    rel_files = [
        "eval/datasets/customers.json",
        "eval/datasets/docs.json",
        "eval/datasets/tickets.json",
        "eval/datasets/bad_quote_cases.json",
        "eval/hidden_profiles/profiles.json",
    ]
    for rel in rel_files:
        assert (dir_a / rel).read_bytes() == (dir_b / rel).read_bytes()


def test_committed_datasets_meet_prd_constraints() -> None:
    root = find_repo_root()
    docs = json.loads((root / "eval/datasets/docs.json").read_text(encoding="utf-8"))
    tickets = json.loads((root / "eval/datasets/tickets.json").read_text(encoding="utf-8"))
    bad_quotes = json.loads(
        (root / "eval/datasets/bad_quote_cases.json").read_text(encoding="utf-8")
    )
    profiles = json.loads((root / "eval/hidden_profiles/profiles.json").read_text(encoding="utf-8"))

    assert len(docs) >= 40
    assert len(tickets) >= 150
    assert len(bad_quotes) >= 5
    assert len(profiles) == len(tickets)

    tiers = {t["tier"] for t in tickets}
    assert tiers == {"LOW", "MODERATE", "HARD"}
    assert sum(1 for t in tickets if t["tier"] == "LOW") >= 50
    assert sum(1 for t in tickets if t["tier"] == "MODERATE") >= 60
    assert sum(1 for t in tickets if t["tier"] == "HARD") >= 40

    test_tickets = [t for t in tickets if t["split"] == "TEST"]
    train_tickets = [t for t in tickets if t["split"] == "TRAIN"]
    assert 0.65 <= len(train_tickets) / len(tickets) <= 0.75
    assert any(t["family_status"] == "SEEN" for t in test_tickets)
    assert any(t["family_status"] == "UNSEEN" for t in test_tickets)

    nuances = {t["sentiment_nuance"] for t in tickets}
    assert {"sarcasm", "polite_but_urgent", "angry_but_trivial", "repeat_contact"}.issubset(nuances)
