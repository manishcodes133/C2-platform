"""Rule Engine module configuration.

Values are read from ``backend/.env`` at import time, following the same
pattern as ``modules.access_control.config``. Nothing here touches the
platform-wide ``app.config.settings``.

``enabled`` is the Phase 3 kill switch: while false, ``handle_event`` is a
no-op and no background worker/queue is created.
"""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent


class RuleEngineSettings(BaseSettings):
    """Runtime configuration for the Rule Engine module."""

    # ── Module master switch (Phase 3 kill switch) ──────────────────────────
    enabled: bool = Field(False, validation_alias="RULE_ENGINE_ENABLED")

    # ── Ingestion queue ───────────────────────────────────────────────────────
    queue_max_size: int = Field(1000, validation_alias="RULE_ENGINE_QUEUE_MAX_SIZE", ge=1)

    # ── Loop protection ──────────────────────────────────────────────────────
    max_depth: int = Field(1, validation_alias="RULE_ENGINE_MAX_DEPTH", ge=0)

    # ── Execution log sampling & retention ───────────────────────────────────
    # Fraction (0..1) of NON-matching evaluations that get a log row anyway.
    # Matches and errors are always logged regardless of this setting.
    log_sample_rate: float = Field(0.0, validation_alias="RULE_ENGINE_LOG_SAMPLE_RATE", ge=0.0, le=1.0)
    log_retention_days: int = Field(30, validation_alias="RULE_ENGINE_LOG_RETENTION_DAYS", ge=1)

    # ── Rule cache ────────────────────────────────────────────────────────────
    # Fallback reload interval used only when Redis is unavailable (no
    # cross-worker invalidation possible, so workers self-expire the cache).
    cache_fallback_ttl_seconds: int = Field(30, validation_alias="RULE_ENGINE_CACHE_FALLBACK_TTL_SECONDS", ge=1)

    # ── Windowed counters ─────────────────────────────────────────────────────
    # Hard cap on entries kept per (event_type, scope) key, in Redis and in the
    # in-memory fallback. A busier key saturates at this count (undercounts).
    counter_max_entries: int = Field(5000, validation_alias="RULE_ENGINE_COUNTER_MAX_ENTRIES", ge=10)
    # Cap on distinct keys held by the per-process in-memory fallback.
    counter_fallback_max_keys: int = Field(2000, validation_alias="RULE_ENGINE_COUNTER_FALLBACK_MAX_KEYS", ge=10)

    model_config = {
        "env_file": str(BASE_DIR / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True,
    }


def load_settings() -> RuleEngineSettings:
    return RuleEngineSettings()


settings = load_settings()
