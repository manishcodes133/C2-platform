"""
config.py
=========

Loads all settings from backend/.env via pydantic-settings.

No lru_cache — avoids stale config across hot-reloads and test overrides.
"""

from pathlib import Path
from typing import List

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent  # -> backend/


class Settings(BaseSettings):

    # -----------------------------------------------------------------------
    # Core
    # -----------------------------------------------------------------------

    APP_NAME: str = "C2 Platform"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # -----------------------------------------------------------------------
    # Security
    # -----------------------------------------------------------------------

    SECRET_KEY: str = Field(...)

    ALGORITHM: str = "HS256"

    ACCESS_TOKEN_EXPIRE_MINUTES: int = 2880

    ACCESS_TOKEN_COOKIE_NAME: str = "access_token"
    ACCESS_TOKEN_COOKIE_SAMESITE: str = "lax"
    ACCESS_TOKEN_COOKIE_SECURE: bool | None = None

    PASSWORD_RESET_TOKEN_TTL_MINUTES: int = 15
    PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV: bool | None = None

    # -----------------------------------------------------------------------
    # Bootstrap accounts
    # -----------------------------------------------------------------------

    ADMIN_BOOTSTRAP_USERNAME: str | None = None
    ADMIN_BOOTSTRAP_EMAIL: str | None = None
    ADMIN_BOOTSTRAP_PASSWORD: str | None = None

    OPERATOR_BOOTSTRAP_USERNAME: str | None = None
    OPERATOR_BOOTSTRAP_EMAIL: str | None = None
    OPERATOR_BOOTSTRAP_PASSWORD: str | None = None

    # -----------------------------------------------------------------------
    # Database
    # -----------------------------------------------------------------------

    # Async URL:
    # postgresql+asyncpg://user:password@localhost:5432/database
    DATABASE_URL: str = Field(...)

    # Optional sync URL:
    # postgresql+psycopg2://user:password@localhost:5432/database
    SYNC_DATABASE_URL: str | None = None

    # -----------------------------------------------------------------------
    # CORS
    # -----------------------------------------------------------------------

    # Explicit origins supplied from .env via CORS_ORIGINS or BACKEND_CORS_ORIGINS
    # e.g.: CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
    CORS_ORIGINS: str | List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    BACKEND_CORS_ORIGIN_REGEX: str | None = None

    # -----------------------------------------------------------------------
    # Rate limiting
    # -----------------------------------------------------------------------

    RATE_LIMIT_PER_MINUTE: int = 60

    # -----------------------------------------------------------------------
    # WebSocket
    # -----------------------------------------------------------------------

    WS_HEARTBEAT_INTERVAL: int = 30

    # -----------------------------------------------------------------------
    # Logging
    # -----------------------------------------------------------------------

    LOG_LEVEL: str = "INFO"

    # -----------------------------------------------------------------------
    # Decodio
    # -----------------------------------------------------------------------

    # DECODIO_ENABLED: bool = True
    # DECODIO_HOST: str = "192.168.2.213"
    # DECODIO_PORT: int = 12346
    # DECODIO_CONNECT_TIMEOUT_SECONDS: float = 5.0
    # DECODIO_READ_TIMEOUT_SECONDS: float = 45.0
    # DECODIO_HEARTBEAT_INTERVAL_SECONDS: int = 15
    # DECODIO_ACK_TIMEOUT_SECONDS: float = 8.0
    # DECODIO_RECONNECT_MAX_SECONDS: int = 60
    #
    # DECODIO_EXECUTABLE_PATH: str = (
    #     r"C:\Users\Admin\Desktop\Decodio 1.15.0 BETA04\Decodio.exe"
    # )

    # -----------------------------------------------------------------------
    # TCP Listener
    # -----------------------------------------------------------------------

    bootstrap_servers: bool = True

    TCP_LISTENER_HOST: str = "0.0.0.0"
    TCP_LISTENER_PORT: int = 9300

    TCP_LISTENER_IDLE_TIMEOUT_SECONDS: int = 2
    TCP_LISTENER_MAX_LINE_BYTES: int = 16384

    TCP_LISTENER_ENABLED: bool = True

    # ── Direction Finder Resolver Cache ──────────────────────────────────
    DF_ASSET_CACHE_TTL_SECONDS: int = 300
    DF_ASSET_NEGATIVE_CACHE_TTL_SECONDS: int = 30
    DF_ASSET_CACHE_MAX_SIZE: int = 10000

    # ── Direction Finder Resolver Cache ──────────────────────────────────
    DF_ASSET_CACHE_TTL_SECONDS: int = 300
    DF_ASSET_NEGATIVE_CACHE_TTL_SECONDS: int = 30
    DF_ASSET_CACHE_MAX_SIZE: int = 10000

    # -----------------------------------------------------------------------
    # CRFS
    # -----------------------------------------------------------------------

    CRFS_ENABLED: bool = False

    CRFS_HOST: str = "0.0.0.0"
    CRFS_PORT: int = 9400

    CRFS_IDLE_TIMEOUT_SECONDS: int = 30
    CRFS_MAX_MESSAGE_BYTES: int = 1048576

    CRFS_LENGTH_ENDIAN: str = "big"

    CRFS_SIGNAL_POWER_ALERT_THRESHOLD: float = -45.0

    CRFS_AOA_DELTA_ALERT_THRESHOLD_DEG: float = 20.0

    # -----------------------------------------------------------------------
    # Redis / Streaming
    # -----------------------------------------------------------------------

    REDIS_URL: str | None = None

    CRFS_REDIS_STREAM: str = "crfs.events"

    # -----------------------------------------------------------------------
    # MQTT
    # -----------------------------------------------------------------------

    MQTT_ENABLED: bool = True

    MQTT_BROKER_HOST: str = "192.168.1.17"
    MQTT_BROKER_PORT: int = 1883
    MQTT_TOPIC: str = "client1/alerts"

    MQTT_CLIENT_ID: str = "c2_vms_mqtt_client"

    MQTT_KEEPALIVE: int = 60 

    MQTT_RECONNECT_INTERVAL: int = 5
    MQTT_MAX_RECONNECT_INTERVAL: int = 60

    MQTT_USERNAME: str | None = None
    MQTT_PASSWORD: str | None = None

    MQTT_CORRELATION_TIME_WINDOW_MINUTES: int = 15

    MQTT_CORRELATION_SAME_CAMERA: bool = True
    MQTT_CORRELATION_SAME_ALERT_TYPE: bool = True
    MQTT_CORRELATION_SAME_ZONE: bool = True

    # ── Flood Light MQTT ──────────────────────────────────────────────────────
    # If not set, the Flood Light MQTT service falls back to MQTT_* base values.
    FL_MQTT_ENABLED: bool | None = None           # default: same as MQTT_ENABLED
    FL_MQTT_BROKER_HOST: str | None = None        # default: same as MQTT_BROKER_HOST
    FL_MQTT_BROKER_PORT: int | None = None        # default: same as MQTT_BROKER_PORT
    FL_MQTT_CLIENT_ID: str = "c2_flood_light_mqtt_client"
    FL_MQTT_BASE_TOPIC: str = "DYNASAS/lighting"
    FL_MQTT_KEEPALIVE: int | None = None          # default: same as MQTT_KEEPALIVE
    FL_MQTT_RECONNECT_INTERVAL: int | None = None
    FL_MQTT_MAX_RECONNECT_INTERVAL: int | None = None
    FL_MQTT_USERNAME: str | None = None
    FL_MQTT_PASSWORD: str | None = None
    FL_MQTT_PUBLISH_QOS: int = 1


    # ── Ollama (INTELL-I Search) ─────────────────────────────────────────────
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.2"
    OLLAMA_TIMEOUT_SECONDS: float = 30.0


    # ── Radar Ingestion ──────────────────────────────────────────────────────
    RADAR_BIND_HOST: str = "0.0.0.0"

    # ── Validators ────────────────────────────────────────────────────────

    @model_validator(mode="after")
    def apply_defaults_and_validate(self):

        is_dev = self.ENVIRONMENT.lower() == "development"

        # -------------------------------------------------------------------
        # Parse and normalize CORS origins
        # -------------------------------------------------------------------
        origins: list[str] = []
        raw_origins = self.CORS_ORIGINS or self.BACKEND_CORS_ORIGINS
        if isinstance(raw_origins, str):
            raw_str = raw_origins.strip()
            if raw_str.startswith("["):
                import json
                try:
                    origins = [str(o).strip() for o in json.loads(raw_str) if str(o).strip()]
                except Exception:
                    origins = [o.strip() for o in raw_str.split(",") if o.strip()]
            else:
                origins = [o.strip() for o in raw_str.split(",") if o.strip()]
        elif isinstance(raw_origins, (list, tuple, set)):
            origins = [str(o).strip() for o in raw_origins if str(o).strip()]

        if not origins:
            origins = ["http://localhost:3000", "http://127.0.0.1:3000"]

        deduped: list[str] = []
        for o in origins:
            if o not in deduped:
                deduped.append(o)
        self.BACKEND_CORS_ORIGINS = deduped
        self.CORS_ORIGINS = deduped

        # -------------------------------------------------------------------
        # Secure cookie defaults
        # -------------------------------------------------------------------

        if self.ACCESS_TOKEN_COOKIE_SECURE is None:
            self.ACCESS_TOKEN_COOKIE_SECURE = not is_dev

        # -------------------------------------------------------------------
        # Password reset token visibility
        # -------------------------------------------------------------------

        if self.PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV is None:
            self.PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV = is_dev

        # -------------------------------------------------------------------
        # Redis required outside development
        # -------------------------------------------------------------------

        if not is_dev and not self.REDIS_URL:
            raise ValueError(
                "REDIS_URL must be set outside development "
                "for secure token revocation"
            )

        # -------------------------------------------------------------------
        # Optional DATABASE_URL validation
        # -------------------------------------------------------------------

        # Uncomment if you want to strictly require asyncpg.
        #
        # if not self.DATABASE_URL.startswith("postgresql+asyncpg://"):
        #     raise ValueError(
        #         "DATABASE_URL must use postgresql+asyncpg:// driver. "
        #         f"Got: {self.DATABASE_URL!r}\n"
        #         "Example:\n"
        #         "DATABASE_URL="
        #         "postgresql+asyncpg://c2user:postgres@localhost:5432/c2db"
        #     )

        # -------------------------------------------------------------------
        # Optional Docker hostname validation
        # -------------------------------------------------------------------

        # for bad_hostname in (
        #     "@c2_postgres:",
        #     "@postgres:",
        #     "@db:",
        # ):
        #     if bad_hostname in self.DATABASE_URL:
        #         raise ValueError(
        #             f"DATABASE_URL contains Docker-internal hostname "
        #             f"{bad_hostname!r}. "
        #             "Use localhost when backend runs directly on host."
        #         )

        return self

    # -----------------------------------------------------------------------
    # Pydantic Settings Configuration
    # -----------------------------------------------------------------------

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )


# ---------------------------------------------------------------------------
# Settings instance
# ---------------------------------------------------------------------------

# No lru_cache so hot reload / testing can recreate configuration.
settings = Settings()


# ---------------------------------------------------------------------------
# Startup debug output
# ---------------------------------------------------------------------------

print(f"[config] APP_NAME        : {settings.APP_NAME}")
print(f"[config] ENVIRONMENT     : {settings.ENVIRONMENT}")
print(f"[config] DEBUG           : {settings.DEBUG}")

print(f"[config] DATABASE_URL    : {settings.DATABASE_URL}")

print(
    "[config] SYNC_DB_URL     : "
    f"{settings.SYNC_DATABASE_URL or '(will be derived from DATABASE_URL)'}"
)

print(
    "[config] REDIS_URL       : "
    f"{settings.REDIS_URL or '(not set)'}"
)

print(
    "[config] CORS_REGEX      : "
    f"{settings.BACKEND_CORS_ORIGIN_REGEX}"
)