from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# 10 services (>= 8 required by Phase 1 gate)
SERVICES: list[str] = [
    "api-gateway",
    "auth-service",
    "checkout-service",
    "payment-worker",
    "orders-db",
    "redis-cache",
    "billing-cron",
    "notification-svc",
    "search-index",
    "edge-proxy",
]

# Directed dependency graph: service -> list of upstream/downstream dependencies
DEPENDENCY_GRAPH: dict[str, dict[str, list[str]]] = {
    "edge-proxy": {"upstream": [], "downstream": ["api-gateway"]},
    "api-gateway": {
        "upstream": ["edge-proxy"],
        "downstream": ["auth-service", "checkout-service", "search-index"],
    },
    "auth-service": {"upstream": ["api-gateway"], "downstream": ["redis-cache", "orders-db"]},
    "checkout-service": {
        "upstream": ["api-gateway"],
        "downstream": ["payment-worker", "orders-db", "redis-cache"],
    },
    "payment-worker": {
        "upstream": ["checkout-service", "billing-cron"],
        "downstream": ["orders-db", "notification-svc"],
    },
    "orders-db": {
        "upstream": ["auth-service", "checkout-service", "payment-worker", "billing-cron"],
        "downstream": [],
    },
    "redis-cache": {"upstream": ["auth-service", "checkout-service"], "downstream": []},
    "billing-cron": {"upstream": [], "downstream": ["payment-worker", "orders-db"]},
    "notification-svc": {"upstream": ["payment-worker"], "downstream": []},
    "search-index": {"upstream": ["api-gateway"], "downstream": ["redis-cache"]},
}

DEFAULT_CHATTER_LOGS: list[str] = [
    "2026-11-26T10:00:01Z INFO healthcheck_ok latency_ms=4 status=200",
    "2026-11-26T10:00:15Z INFO request_completed method=GET path=/v1/status status=200",
    "2026-11-26T10:00:30Z DEBUG cache_lookup key=cfg:global hit=true",
    "2026-11-26T10:00:45Z INFO worker_heartbeat queue_depth=2 active_threads=8",
    "2026-11-26T10:01:00Z INFO metrics_flushed points=42",
]


@dataclass(frozen=True)
class FaultScenario:
    scenario_id: str
    title: str
    fault_type: str  # SOFTWARE | CONFIG | HARDWARE | THIRD_PARTY
    expected_tier: str  # MODERATE | HARD
    family_status: str  # SEEN | UNSEEN
    root_cause_id: str
    affected_services: list[str]
    service_health: dict[str, dict[str, Any]] = field(default_factory=dict)
    service_metrics: dict[str, dict[str, list[dict[str, Any]]]] = field(default_factory=dict)
    service_logs: dict[str, list[str]] = field(default_factory=dict)
    service_deploys: dict[str, list[dict[str, Any]]] = field(default_factory=dict)


SCENARIOS: dict[str, FaultScenario] = {
    "bad_deploy_checkout": FaultScenario(
        scenario_id="bad_deploy_checkout",
        title="Checkout service regression after v2.14.3 deploy",
        fault_type="SOFTWARE",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_bad_deploy_checkout_v2_14_3",
        affected_services=["checkout-service", "api-gateway"],
        service_health={
            "checkout-service": {
                "status": "degraded",
                "error_rate": 0.42,
                "p99_latency_ms": 1850,
                "active_alerts": ["High5xxRateCheckout"],
            },
            "api-gateway": {
                "status": "degraded",
                "error_rate": 0.14,
                "p99_latency_ms": 920,
                "active_alerts": ["UpstreamCheckout5xx"],
            },
        },
        service_metrics={
            "checkout-service": {
                "error_rate": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 0.01},
                    {"ts": "2026-11-26T09:55:00Z", "value": 0.41},
                    {"ts": "2026-11-26T10:00:00Z", "value": 0.42},
                ],
                "latency_ms": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 110},
                    {"ts": "2026-11-26T09:55:00Z", "value": 1820},
                ],
            }
        },
        service_logs={
            "checkout-service": [
                *DEFAULT_CHATTER_LOGS,
                "2026-11-26T09:54:12Z INFO deploy_rollout version=v2.14.3 commit=9f12c0a",
                (
                    "2026-11-26T09:55:03Z ERROR NullPointerException at "
                    "TaxCalculator.compute(TaxCalculator.java:142) missing field tax_region"
                ),
                (
                    "2026-11-26T09:55:19Z ERROR request_failed path=/v1/checkout status=500 "
                    "cause=TaxCalculator.compute"
                ),
            ]
        },
        service_deploys={
            "checkout-service": [
                {
                    "version": "v2.14.3",
                    "deployed_at": "2026-11-26T09:54:00Z",
                    "author": "ci-bot",
                    "commit": "9f12c0a",
                    "notes": "Refactor regional tax calculation",
                },
                {
                    "version": "v2.14.2",
                    "deployed_at": "2026-11-24T14:20:00Z",
                    "author": "ci-bot",
                    "commit": "4a881e1",
                    "notes": "Patch cart currency rounding",
                },
            ]
        },
    ),
    "db_pool_exhaustion": FaultScenario(
        scenario_id="db_pool_exhaustion",
        title="Orders DB connection pool exhausted",
        fault_type="SOFTWARE",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_db_pool_exhaustion_orders_db",
        affected_services=["orders-db", "checkout-service", "auth-service"],
        service_health={
            "orders-db": {
                "status": "degraded",
                "error_rate": 0.25,
                "p99_latency_ms": 3100,
                "active_alerts": ["OrdersDBConnectionsMaxed"],
            },
            "checkout-service": {
                "status": "degraded",
                "error_rate": 0.28,
                "p99_latency_ms": 3200,
                "active_alerts": ["CheckoutDBTimeout"],
            },
        },
        service_metrics={
            "orders-db": {
                "db_connections_used": [
                    {"ts": "2026-11-26T09:45:00Z", "value": 45},
                    {"ts": "2026-11-26T09:55:00Z", "value": 100},
                    {"ts": "2026-11-26T10:00:00Z", "value": 100},
                ]
            }
        },
        service_logs={
            "orders-db": [
                *DEFAULT_CHATTER_LOGS,
                "2026-11-26T09:56:02Z WARN connection_pool_utilization=100% max_connections=100",
                (
                    "2026-11-26T09:56:15Z ERROR FATAL: remaining connection slots are reserved "
                    "for non-replication superuser connections"
                ),
            ],
            "checkout-service": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:56:18Z ERROR PoolAcquireTimeout: timeout acquiring connection "
                    "from orders-db pool after 3000ms"
                ),
            ],
        },
    ),
    "expired_tls_cert": FaultScenario(
        scenario_id="expired_tls_cert",
        title="Expired TLS certificate on edge-proxy",
        fault_type="CONFIG",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_expired_tls_cert_edge",
        affected_services=["edge-proxy", "api-gateway"],
        service_health={
            "edge-proxy": {
                "status": "unhealthy",
                "error_rate": 0.95,
                "p99_latency_ms": 40,
                "active_alerts": ["TLSCertificateExpired"],
            }
        },
        service_metrics={
            "edge-proxy": {
                "tls_handshake_failures": [
                    {"ts": "2026-11-26T09:55:00Z", "value": 0},
                    {"ts": "2026-11-26T10:00:00Z", "value": 840},
                ]
            }
        },
        service_logs={
            "edge-proxy": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T10:00:02Z ERROR tls_handshake_failed reason=certificate_expired "
                    "cn=*.api.triage-demo.local expired_at=2026-11-26T09:59:59Z"
                ),
            ]
        },
    ),
    "queue_backlog_payments": FaultScenario(
        scenario_id="queue_backlog_payments",
        title="Payment worker queue backlog",
        fault_type="SOFTWARE",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_queue_backlog_payment_worker",
        affected_services=["payment-worker", "notification-svc"],
        service_health={
            "payment-worker": {
                "status": "degraded",
                "error_rate": 0.08,
                "p99_latency_ms": 4500,
                "active_alerts": ["PaymentQueueLagHigh"],
            }
        },
        service_metrics={
            "payment-worker": {
                "queue_depth": [
                    {"ts": "2026-11-26T09:40:00Z", "value": 15},
                    {"ts": "2026-11-26T09:50:00Z", "value": 4200},
                    {"ts": "2026-11-26T10:00:00Z", "value": 9850},
                ]
            }
        },
        service_logs={
            "payment-worker": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:52:10Z WARN consumer_lag=9850 partition=3 "
                    "worker_concurrency=1"
                ),
                (
                    "2026-11-26T09:55:00Z ERROR job_timeout job_id=pay_9912 "
                    "msg=worker_pool_saturated"
                ),
            ]
        },
    ),
    "memory_leak_search": FaultScenario(
        scenario_id="memory_leak_search",
        title="Search index OOMKill loop due to memory leak",
        fault_type="SOFTWARE",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_memory_leak_search_index",
        affected_services=["search-index"],
        service_health={
            "search-index": {
                "status": "degraded",
                "error_rate": 0.35,
                "p99_latency_ms": 2200,
                "active_alerts": ["SearchIndexOOMRestart"],
            }
        },
        service_metrics={
            "search-index": {
                "memory_pct": [
                    {"ts": "2026-11-26T09:45:00Z", "value": 78.0},
                    {"ts": "2026-11-26T09:55:00Z", "value": 99.4},
                ]
            }
        },
        service_logs={
            "search-index": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:56:11Z ERROR OutOfMemoryError: Java heap space "
                    "limit_mb=2048 used_mb=2047"
                ),
                "2026-11-26T09:56:12Z WARN container_restart reason=OOMKilled exit_code=137",
            ]
        },
    ),
    "dns_resolution_failure": FaultScenario(
        scenario_id="dns_resolution_failure",
        title="CoreDNS NXDOMAIN failures for internal auth-service",
        fault_type="CONFIG",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_dns_failure_auth_service",
        affected_services=["api-gateway", "auth-service"],
        service_health={
            "api-gateway": {
                "status": "degraded",
                "error_rate": 0.51,
                "p99_latency_ms": 450,
                "active_alerts": ["GatewayDNSLookupFailure"],
            }
        },
        service_metrics={
            "api-gateway": {
                "dns_errors": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 0},
                    {"ts": "2026-11-26T10:00:00Z", "value": 312},
                ]
            }
        },
        service_logs={
            "api-gateway": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:58:01Z ERROR DNSLookupError host=auth-service.internal "
                    "rcode=NXDOMAIN server=10.96.0.10"
                ),
            ]
        },
    ),
    "rate_limit_gateway": FaultScenario(
        scenario_id="rate_limit_gateway",
        title="Overly strict API gateway rate limit config",
        fault_type="CONFIG",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_rate_limit_gateway_config",
        affected_services=["api-gateway"],
        service_health={
            "api-gateway": {
                "status": "degraded",
                "error_rate": 0.30,
                "p99_latency_ms": 35,
                "active_alerts": ["High429RateGateway"],
            }
        },
        service_metrics={
            "api-gateway": {
                "http_429_count": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 12},
                    {"ts": "2026-11-26T10:00:00Z", "value": 1450},
                ]
            }
        },
        service_logs={
            "api-gateway": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:57:04Z WARN rate_limit_exceeded status=429 "
                    "limit_rpm=60 policy=default_strict"
                ),
            ]
        },
        service_deploys={
            "api-gateway": [
                {
                    "version": "cfg-20261126-01",
                    "deployed_at": "2026-11-26T09:50:00Z",
                    "author": "ops-config",
                    "commit": "c8812ab",
                    "notes": "Update gateway rate_limit_rpm to 60",
                }
            ]
        },
    ),
    "disk_full_orders_db": FaultScenario(
        scenario_id="disk_full_orders_db",
        title="Orders DB WAL volume disk full",
        fault_type="CONFIG",
        expected_tier="MODERATE",
        family_status="SEEN",
        root_cause_id="rc_disk_full_orders_db",
        affected_services=["orders-db", "billing-cron"],
        service_health={
            "orders-db": {
                "status": "unhealthy",
                "error_rate": 0.70,
                "p99_latency_ms": 1200,
                "active_alerts": ["OrdersDBDiskFull"],
            }
        },
        service_metrics={
            "orders-db": {
                "disk_used_pct": [
                    {"ts": "2026-11-26T09:45:00Z", "value": 94.2},
                    {"ts": "2026-11-26T10:00:00Z", "value": 100.0},
                ]
            }
        },
        service_logs={
            "orders-db": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:58:22Z ERROR PANIC: could not write to log file "
                    "pg_wal/0000000100000042: No space left on device"
                ),
            ]
        },
    ),
    "redis_eviction_storm": FaultScenario(
        scenario_id="redis_eviction_storm",
        title="Redis maxmemory eviction storm causing session drops",
        fault_type="CONFIG",
        expected_tier="MODERATE",
        family_status="UNSEEN",
        root_cause_id="rc_redis_eviction_storm",
        affected_services=["redis-cache", "auth-service"],
        service_health={
            "redis-cache": {
                "status": "degraded",
                "error_rate": 0.05,
                "p99_latency_ms": 180,
                "active_alerts": ["RedisHighEvictions"],
            }
        },
        service_metrics={
            "redis-cache": {
                "evicted_keys_per_sec": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 0},
                    {"ts": "2026-11-26T10:00:00Z", "value": 920},
                ]
            }
        },
        service_logs={
            "redis-cache": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:59:00Z WARN maxmemory_reached policy=allkeys-lru "
                    "evicted_keys=55200"
                ),
            ],
            "auth-service": [
                *DEFAULT_CHATTER_LOGS,
                "2026-11-26T09:59:05Z WARN session_cache_miss forced_reauth=true",
            ],
        },
    ),
    "auth_jwt_clock_skew": FaultScenario(
        scenario_id="auth_jwt_clock_skew",
        title="Auth service JWT validation fails due to NTP clock skew",
        fault_type="SOFTWARE",
        expected_tier="MODERATE",
        family_status="UNSEEN",
        root_cause_id="rc_auth_jwt_clock_skew",
        affected_services=["auth-service", "api-gateway"],
        service_health={
            "auth-service": {
                "status": "degraded",
                "error_rate": 0.44,
                "p99_latency_ms": 95,
                "active_alerts": ["AuthJWTValidationFail"],
            }
        },
        service_metrics={
            "auth-service": {
                "jwt_reject_rate": [
                    {"ts": "2026-11-26T09:50:00Z", "value": 0.01},
                    {"ts": "2026-11-26T10:00:00Z", "value": 0.44},
                ]
            }
        },
        service_logs={
            "auth-service": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:59:11Z ERROR ImmatureSignatureError: token nbf is in "
                    "the future by 184s clock_skew_detected"
                ),
            ]
        },
    ),
    "nvme_raid_degraded": FaultScenario(
        scenario_id="nvme_raid_degraded",
        title="NVMe RAID controller hardware fault on orders-db host",
        fault_type="HARDWARE",
        expected_tier="HARD",
        family_status="SEEN",
        root_cause_id="rc_nvme_raid_hardware_fault",
        affected_services=["orders-db"],
        service_health={
            "orders-db": {
                "status": "unhealthy",
                "error_rate": 0.62,
                "p99_latency_ms": 5400,
                "active_alerts": ["HardwareRAIDDegraded"],
            }
        },
        service_logs={
            "orders-db": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:57:40Z ERROR nvme0n1: I/O error dev=nvme0n1 sector=448120 "
                    "status=MEDIA_ERROR_HARDWARE"
                ),
            ]
        },
    ),
    "stripe_webhook_outage": FaultScenario(
        scenario_id="stripe_webhook_outage",
        title="Third-party Stripe payment API outage",
        fault_type="THIRD_PARTY",
        expected_tier="HARD",
        family_status="SEEN",
        root_cause_id="rc_stripe_third_party_outage",
        affected_services=["payment-worker", "billing-cron"],
        service_health={
            "payment-worker": {
                "status": "degraded",
                "error_rate": 0.80,
                "p99_latency_ms": 3800,
                "active_alerts": ["ExternalStripe503"],
            }
        },
        service_logs={
            "payment-worker": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:58:50Z ERROR ExternalProviderError provider=stripe "
                    "status=503 body=upstream_maintenance"
                ),
            ]
        },
    ),
    "multi_region_db_split_brain": FaultScenario(
        scenario_id="multi_region_db_split_brain",
        title="Multi-region DB replication split-brain with potential data loss",
        fault_type="SOFTWARE",
        expected_tier="HARD",
        family_status="UNSEEN",
        root_cause_id="rc_db_split_brain_outage",
        affected_services=["orders-db", "checkout-service", "payment-worker"],
        service_health={
            "orders-db": {
                "status": "unhealthy",
                "error_rate": 0.90,
                "p99_latency_ms": 6000,
                "active_alerts": ["PrimarySplitBrainDetected", "DataLossRisk"],
            }
        },
        service_logs={
            "orders-db": [
                *DEFAULT_CHATTER_LOGS,
                (
                    "2026-11-26T09:59:30Z ERROR FATAL replication_split_brain "
                    "two_primaries_active=true"
                ),
            ]
        },
    ),
    "nic_link_flap_edge": FaultScenario(
        scenario_id="nic_link_flap_edge",
        title="Physical NIC link flapping on edge-proxy rack switch",
        fault_type="HARDWARE",
        expected_tier="HARD",
        family_status="UNSEEN",
        root_cause_id="rc_nic_link_flap_hardware",
        affected_services=["edge-proxy"],
        service_health={
            "edge-proxy": {
                "status": "unhealthy",
                "error_rate": 0.55,
                "p99_latency_ms": 2900,
                "active_alerts": ["PhysicalLinkFlap"],
            }
        },
        service_logs={
            "edge-proxy": [
                *DEFAULT_CHATTER_LOGS,
                "2026-11-26T09:59:45Z ERROR kernel: eth0: NIC Link is Down carrier_lost",
            ]
        },
    ),
}


def get_service_health_data(service: str, scenario_id: str | None = None) -> dict[str, Any]:
    if service not in SERVICES:
        raise KeyError(f"Unknown service: {service}")
    if scenario_id and scenario_id in SCENARIOS:
        override = SCENARIOS[scenario_id].service_health.get(service)
        if override:
            return {"service": service, "scenario_id": scenario_id, **override}
    return {
        "service": service,
        "scenario_id": scenario_id or "healthy",
        "status": "healthy",
        "error_rate": 0.002,
        "p99_latency_ms": 42,
        "active_alerts": [],
    }


def get_service_metrics_data(
    service: str, metric: str, window: str = "15m", scenario_id: str | None = None
) -> dict[str, Any]:
    if service not in SERVICES:
        raise KeyError(f"Unknown service: {service}")
    if scenario_id and scenario_id in SCENARIOS:
        svc_metrics = SCENARIOS[scenario_id].service_metrics.get(service, {})
        if metric in svc_metrics:
            return {
                "service": service,
                "metric": metric,
                "window": window,
                "points": svc_metrics[metric],
            }
    return {
        "service": service,
        "metric": metric,
        "window": window,
        "points": [
            {"ts": "2026-11-26T09:50:00Z", "value": 0.01},
            {"ts": "2026-11-26T10:00:00Z", "value": 0.01},
        ],
    }


def get_service_logs_data(
    service: str, query: str = "", window: str = "15m", scenario_id: str | None = None
) -> dict[str, Any]:
    if service not in SERVICES:
        raise KeyError(f"Unknown service: {service}")
    lines = list(DEFAULT_CHATTER_LOGS)
    if scenario_id and scenario_id in SCENARIOS:
        lines = list(SCENARIOS[scenario_id].service_logs.get(service, DEFAULT_CHATTER_LOGS))
    if query:
        q = query.lower()
        filtered = [ln for ln in lines if q in ln.lower()]
        if filtered:
            lines = filtered
    return {"service": service, "window": window, "lines": lines}


def get_service_deploys_data(service: str, scenario_id: str | None = None) -> dict[str, Any]:
    if service not in SERVICES:
        raise KeyError(f"Unknown service: {service}")
    if scenario_id and scenario_id in SCENARIOS:
        deploys = SCENARIOS[scenario_id].service_deploys.get(service)
        if deploys is not None:
            return {"service": service, "deploys": deploys}
    return {
        "service": service,
        "deploys": [
            {
                "version": "v2.10.0",
                "deployed_at": "2026-11-20T08:00:00Z",
                "author": "ci-bot",
                "commit": "1100abc",
                "notes": "Routine dependency bump",
            }
        ],
    }
