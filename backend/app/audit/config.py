"""Audit Log configuration.

Read from ``backend/.env`` / the environment at import time (same pattern as
``modules.rule_engine.config``); nothing here writes to ``.env``. List-valued
settings are comma-separated strings with ``*`` wildcards (fnmatch), matched
against both the route template (``/alerts/{alert_id}/ack``) and the concrete
path.
"""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Authenticated GETs worth recording: credential/stream issuance, exports and
# downloads, and reading the audit log itself.
_DEFAULT_INCLUDE_GET = ",".join(
    [
        "/api/audit-logs",
        "/api/audit-logs/*",
        "/api/access-control/facechk/tokens",
        "/reports/download/*",
        "/direction-finders/export/*",
        "/api/vms/exports/*",
        "/api/vms/download",
    ]
)

_DEFAULT_TRUSTED_PROXIES = "127.0.0.0/8,::1/128,172.16.0.0/12"

# Never recorded, whatever the method: auth endpoints (logged explicitly with
# their own actions), health/docs/static, websockets, and endpoints a page
# calls on a timer. (Debug GETs need no entry here: GETs are only recorded when
# on the include list, and POST /debug/force-flush must be audited.)
_DEFAULT_EXCLUDE = ",".join(
    [
        "/auth/login",
        "/auth/logout",
        "/auth/me",
        "/auth/password-reset/*",
        "/health*",
        "/docs*",
        "/redoc*",
        "/openapi.json",
        "/static/*",
        "/ws/*",
        "/api/audit-logs/filters",  # dropdown options, loaded with every page view
        # Rule builder dry-runs: nothing changes, so they are noise. Rule
        # create/update/enable/disable/delete/restore are NOT excluded.
        "/api/rules/validate",
        "/api/rules/*/test",
        "/api/vms/events/sync",
        "/api/vms/cameras/*/webrtc/*",
    ]
)


class AuditSettings(BaseSettings):
    enabled: bool = Field(True, validation_alias="AUDIT_LOG_ENABLED")
    retention_days: int = Field(365, validation_alias="AUDIT_LOG_RETENTION_DAYS", ge=1)
    queue_size: int = Field(5000, validation_alias="AUDIT_LOG_QUEUE_SIZE", ge=1)
    include_get_paths: str = Field(_DEFAULT_INCLUDE_GET, validation_alias="AUDIT_LOG_INCLUDE_GET_PATHS")
    exclude_paths: str = Field(_DEFAULT_EXCLUDE, validation_alias="AUDIT_LOG_EXCLUDE_PATHS")
    # X-Forwarded-For is honoured ONLY when the direct peer is inside one of
    # these networks (comma-separated IPs / CIDRs). Default: loopback and the
    # Docker bridge range. Set empty to never trust the header.
    trusted_proxies: str = Field(_DEFAULT_TRUSTED_PROXIES, validation_alias="AUDIT_TRUSTED_PROXIES")
    # A plain audit.view (no user filter) is recorded at most once per user per window.
    view_dedupe_window_seconds: int = Field(300, validation_alias="AUDIT_LOG_VIEW_DEDUPE_SECONDS", ge=0)
    max_value_chars: int = Field(500, validation_alias="AUDIT_LOG_MAX_VALUE_CHARS", ge=20)
    export_max_rows: int = Field(50_000, validation_alias="AUDIT_LOG_EXPORT_MAX_ROWS", ge=1)
    # An invalid/expired token is recorded at most once per client in this window.
    token_problem_window_seconds: int = Field(60, validation_alias="AUDIT_LOG_TOKEN_PROBLEM_WINDOW_SECONDS", ge=1)
    prune_interval_seconds: int = Field(86_400, validation_alias="AUDIT_LOG_PRUNE_INTERVAL_SECONDS", ge=60)

    model_config = {
        "env_file": str(BASE_DIR / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True,
    }

    @staticmethod
    def _split(value: str) -> list[str]:
        return [p.strip() for p in value.split(",") if p.strip()]

    @property
    def trusted_proxy_networks(self) -> list:
        import ipaddress

        nets = []
        for part in self._split(self.trusted_proxies):
            try:
                nets.append(ipaddress.ip_network(part, strict=False))
            except ValueError:
                continue  # an invalid entry never widens trust
        return nets

    @property
    def include_get_patterns(self) -> list[str]:
        return self._split(self.include_get_paths)

    @property
    def exclude_patterns(self) -> list[str]:
        return self._split(self.exclude_paths)


settings = AuditSettings()
