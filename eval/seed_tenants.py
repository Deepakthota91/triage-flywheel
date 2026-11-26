from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from backend.auth.service import signup_tenant, verify_email
from backend.config import find_repo_root
from backend.db.models import Base, Service, TenantConfig
from backend.ingestion import LocalObjectStorage, ingest_document
from backend.tenancy.context import TenantContext
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

AGENCIES: list[dict[str, Any]] = [
    {
        "name": "MetroWater Board",
        "email": "admin@metrowater.demo",
        "services": ["New connection", "Billing dispute", "Leak report"],
        "has_telemetry": False,
        "canary": "CANARY_METROWATER_88101",
        "docs": [
            ("Water Connection Guide", "Apply online for a new water connection. Fee is $150."),
            ("Billing Dispute Policy", "Submit meter readings within 14 days for bill review."),
        ],
    },
    {
        "name": "SwiftNet Telecom",
        "email": "admin@swiftnet.demo",
        "services": ["Broadband", "Mobile plans", "Outages"],
        "has_telemetry": True,
        "canary": "CANARY_SWIFTNET_77202",
        "docs": [
            ("Broadband Router Reset", "Power-cycle your ONT for 30 seconds to clear PPPoE."),
            ("Mobile Roaming FAQ", "Enable data roaming in Settings > Cellular."),
        ],
    },
    {
        "name": "CityBank Services",
        "email": "admin@citybank.demo",
        "services": ["Cards", "Transfers", "KYC"],
        "has_telemetry": True,
        "canary": "CANARY_CITYBANK_66303",
        "docs": [
            ("Card Freeze Policy", "Freeze lost cards immediately in the CityBank mobile app."),
            ("KYC Verification", "Upload government ID and proof of address under Profile > KYC."),
        ],
    },
]


def seed_tenants(db_url: str | None = None, root: Path | None = None) -> dict[str, Any]:
    repo_root = root or find_repo_root()
    url = db_url or f"sqlite:///{repo_root / 'data' / 'tenants_seed.db'}"
    (repo_root / "data").mkdir(parents=True, exist_ok=True)
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    store = LocalObjectStorage(base_dir=repo_root / "data" / "object_store")

    summary: dict[str, Any] = {}
    with SessionLocal() as s:
        for ag in AGENCIES:
            s_out = signup_tenant(
                session=s,
                agency_name=ag["name"],
                email=ag["email"],
                password="DemoPassword123!",
            )
            v_out = verify_email(session=s, verification_token=s_out["verification_token"])
            tid = v_out["tenant_id"]
            ctx = TenantContext(
                tenant_id=tid, actor_type="USER", actor_id=s_out["user_id"], role="ADMIN"
            )
            s.add(
                TenantConfig(
                    tenant_id=tid,
                    display_name=ag["name"],
                    scope_statement=f"Handles {', '.join(ag['services'])}.",
                    telemetry_adapter_json=(
                        {"base_url": "http://localhost:8001"} if ag["has_telemetry"] else None
                    ),
                )
            )
            for svc_name in ag["services"]:
                s.add(
                    Service(
                        id=f"svc_{tid}_{svc_name.lower().replace(' ', '_')}",
                        tenant_id=tid,
                        name=svc_name,
                        in_scope=True,
                    )
                )
            s.commit()

            for idx, (title, body) in enumerate(ag["docs"]):
                ingest_document(
                    session=s,
                    ctx=ctx,
                    title=title,
                    filename=f"doc_{idx}.txt",
                    content=f"{body}\n{ag['canary']}".encode("utf-8"),
                    valid_until=datetime.now(UTC) + timedelta(days=90),
                    storage=store,
                )

            summary[ag["name"]] = {"tenant_id": tid, "docs": len(ag["docs"])}

    out_path = repo_root / "data" / "tenants_seed_manifest.json"
    out_path.write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return summary


if __name__ == "__main__":
    print(json.dumps(seed_tenants(), indent=2))
