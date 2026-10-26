"""Map Pop-up module configuration.

Values are read from ``backend/.env`` at import time, following the same
pattern as ``modules.rule_engine.config``. Nothing here touches the
platform-wide ``app.config.settings``.
"""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent

SEVERITY_RANK = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}


class MapPopupSettings(BaseSettings):
    """Runtime configuration for the Map Pop-up module."""

    # ── Volume control (which alerts may pop up) ─────────────────────────────
    min_severity: str = Field("HIGH", validation_alias="MAP_POPUP_MIN_SEVERITY")
    max_age_hours: int = Field(24, validation_alias="MAP_POPUP_MAX_AGE_HOURS", ge=1)
    # Comma-separated alert types that never pop up, e.g. "CROWD_DETECTED,TEMPERATURE".
    excluded_alert_types: str = Field("", validation_alias="MAP_POPUP_EXCLUDED_ALERT_TYPES")

    # ── Restore caps ──────────────────────────────────────────────────────────
    restore_max_popups: int = Field(10, validation_alias="MAP_POPUP_RESTORE_MAX", ge=1)
    max_live_streams: int = Field(4, validation_alias="MAP_POPUP_MAX_LIVE_STREAMS", ge=0)

    # ── Nearest camera ────────────────────────────────────────────────────────
    camera_nearest_radius_m: float = Field(200.0, validation_alias="CAMERA_NEAREST_RADIUS_M", gt=0)
    camera_popup_max: int = Field(2, validation_alias="CAMERA_POPUP_MAX", ge=1)

    # ── Stream tokens ─────────────────────────────────────────────────────────
    stream_token_ttl_seconds: int = Field(180, validation_alias="CAMERA_STREAM_TOKEN_TTL_SECONDS", ge=10)

    model_config = {
        "env_file": str(BASE_DIR / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True,
    }

    @property
    def min_severity_rank(self) -> int:
        # An unrecognised value falls back to HIGH rather than disabling the filter.
        return SEVERITY_RANK.get(self.min_severity.strip().upper(), SEVERITY_RANK["HIGH"])

    @property
    def excluded_types(self) -> set[str]:
        return {t.strip().upper() for t in self.excluded_alert_types.split(",") if t.strip()}


def load_settings() -> MapPopupSettings:
    return MapPopupSettings()


settings = load_settings()
