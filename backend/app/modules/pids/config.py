"""
PIDS module configuration.

Values are read from environment variables at import time; sensible defaults
match the Senstar simulator listening on localhost:850 with Unit ID 1.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


def _get_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _get_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _get_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class PIDSSettings:
    """Runtime configuration for the PIDS NMI client."""

    enabled: bool
    host: str
    unit_id: int                # 1..10
    connect_timeout_seconds: float
    heartbeat_interval_seconds: float
    heartbeat_ack_timeout_seconds: float
    reconnect_min_seconds: float
    reconnect_max_seconds: float
    read_buffer_bytes: int
    initial_devc_query_delay_seconds: float

    @property
    def port(self) -> int:
        # Senstar NMI: TCP port = 849 + Unit ID (Unit ID 1..10 → 850..859).
        return 849 + self.unit_id


def load_settings() -> PIDSSettings:
    return PIDSSettings(
        enabled=_get_bool("PIDS_ENABLED", True),
        host=os.environ.get("PIDS_NM_HOST", "127.0.0.1"),
        unit_id=max(1, min(10, _get_int("PIDS_NM_UNIT_ID", 1))),
        connect_timeout_seconds=_get_float("PIDS_CONNECT_TIMEOUT", 5.0),
        heartbeat_interval_seconds=_get_float("PIDS_HEARTBEAT_INTERVAL", 10.0),
        heartbeat_ack_timeout_seconds=_get_float("PIDS_HEARTBEAT_ACK_TIMEOUT", 8.0),
        reconnect_min_seconds=_get_float("PIDS_RECONNECT_MIN", 1.0),
        reconnect_max_seconds=_get_float("PIDS_RECONNECT_MAX", 30.0),
        read_buffer_bytes=_get_int("PIDS_READ_BUFFER_BYTES", 65536),
        initial_devc_query_delay_seconds=_get_float("PIDS_INITIAL_QUERY_DELAY", 1.0),
    )


settings = load_settings()
