"""
Access Control module configuration.

Values are read from ``backend/.env`` at import time, following the same
pattern as ``modules.pids.config``. Nothing here touches the platform-wide
``app.config.settings``, so adding this module cannot affect other modules.

The FaceChk bearer token is server-side only and must never be forwarded to
the browser.
"""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent


class AccessControlSettings(BaseSettings):
    """Runtime configuration for the Access Control module."""

    # ── Module master switch ─────────────────────────────────────────────────
    enabled: bool = Field(True, validation_alias="ACCESS_CONTROL_ENABLED")

    # ── FaceChk AMS cloud ────────────────────────────────────────────────────
    facechk_base_url: str = Field(
        "https://ams.facechk.com", validation_alias="FACECHK_BASE_URL"
    )
    facechk_public_api_token: str = Field("", validation_alias="FACECHK_PUBLIC_API_TOKEN")
    facechk_token: str = Field("", validation_alias="FACECHK_TOKEN")
    facechk_username: str = Field("", validation_alias="FACECHK_USERNAME")
    facechk_password: str = Field("", validation_alias="FACECHK_PASSWORD")
    facechk_login_type: str = Field("ADMIN", validation_alias="FACECHK_LOGIN_TYPE")
    facechk_crypto_key: str = Field(
        "time123456789123", validation_alias="FACECHK_CRYPTO_KEY"
    )

    # FaceChk documents ``content-type: text/plain`` on a JSON body. Their
    # gateway rejects ``application/json`` on some deployments, so the header
    # is configurable rather than hard-coded.
    facechk_content_type: str = Field(
        "text/plain", validation_alias="FACECHK_CONTENT_TYPE"
    )

    facechk_timeout_seconds: float = Field(
        30.0, validation_alias="FACECHK_TIMEOUT_SECONDS"
    )
    facechk_max_retries: int = Field(3, validation_alias="FACECHK_MAX_RETRIES")

    # Optional office scope; empty means "all offices".
    facechk_office_name: str = Field("", validation_alias="FACECHK_OFFICE_NAME")

    # Optional device-usage scope. FaceChk registers each device with a usage:
    # ATTENDANCE, CANTEEN or ACCESS-CONTROL. Setting this to "ACCESS-CONTROL"
    # pulls only door-reader punches and ignores canteen/attendance-only
    # terminals. Left blank by default because it returns nothing if the
    # customer's readers are still registered as ATTENDANCE devices.
    facechk_device_usage: str = Field("", validation_alias="FACECHK_DEVICE_USAGE")

    # ── Punch poller ─────────────────────────────────────────────────────────
    sync_enabled: bool = Field(True, validation_alias="ACCESS_SYNC_ENABLED")
    sync_interval_seconds: int = Field(
        60, validation_alias="ACCESS_SYNC_INTERVAL_SECONDS", ge=15
    )
    # How far back each poll reaches. A window wider than the interval makes
    # the poller self-healing after downtime; ``(source, external_id)`` keeps
    # the overlap idempotent.
    sync_lookback_hours: int = Field(
        24, validation_alias="ACCESS_SYNC_LOOKBACK_HOURS", ge=1
    )
    sync_max_pages: int = Field(50, validation_alias="ACCESS_SYNC_MAX_PAGES", ge=1)

    # Acknowledge ingested rows back to FaceChk via /detailed/mark/synced.
    # Off by default: marking rows synced is destructive to any *other*
    # consumer polling the same tenant, so it must be opted into.
    sync_mark_synced: bool = Field(False, validation_alias="ACCESS_SYNC_MARK_SYNCED")

    # ── Employee roster refresh ──────────────────────────────────────────────
    employee_sync_enabled: bool = Field(
        True, validation_alias="ACCESS_EMPLOYEE_SYNC_ENABLED"
    )
    employee_sync_interval_seconds: int = Field(
        3600, validation_alias="ACCESS_EMPLOYEE_SYNC_INTERVAL_SECONDS", ge=60
    )
    employee_sync_max_pages: int = Field(
        200, validation_alias="ACCESS_EMPLOYEE_SYNC_MAX_PAGES", ge=1
    )

    # ── Door behaviour ───────────────────────────────────────────────────────
    # A door with a punch inside this window counts as online. FaceChk gives us
    # no heartbeat, so recent activity is the only liveness signal available.
    door_online_grace_seconds: int = Field(
        900, validation_alias="ACCESS_DOOR_ONLINE_GRACE_SECONDS", ge=60
    )
    # When True, a door whose last punch is older than the grace window is
    # demoted to offline. Off by default so a seeded or manually-managed
    # inventory does not go dark simply because nobody walked through a door.
    door_auto_offline: bool = Field(
        False, validation_alias="ACCESS_DOOR_AUTO_OFFLINE"
    )

    # Cap on a GRANT hold-open, regardless of what the client asks for.
    max_hold_open_seconds: int = Field(
        120, validation_alias="ACCESS_MAX_HOLD_OPEN_SECONDS", ge=1
    )

    # ── First-run seed ───────────────────────────────────────────────────────
    # Populates the inventory from the codes the operator page originally
    # hardcoded, but only when access_doors is empty. Never overwrites.
    seed_on_startup: bool = Field(True, validation_alias="ACCESS_SEED_ON_STARTUP")

    # ── Event feed ───────────────────────────────────────────────────────────
    recent_events_limit: int = Field(
        50, validation_alias="ACCESS_RECENT_EVENTS_LIMIT", ge=1, le=500
    )

    @property
    def effective_public_api_token(self) -> str:
        """The dedicated FaceChk Public API token."""
        import re
        raw = self.facechk_public_api_token.strip()
        return re.sub(r"^bearer\s+", "", raw, flags=re.IGNORECASE).strip()

    @property
    def facechk_configured(self) -> bool:
        """True when a dedicated FaceChk Public API token is configured."""
        return bool(self.effective_public_api_token)

    model_config = {
        "env_file": str(BASE_DIR / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True,
    }


def load_settings() -> AccessControlSettings:
    return AccessControlSettings()


settings = load_settings()
