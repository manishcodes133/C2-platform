"""
config.py
=========
Loads all settings from backend/.env via pydantic-settings.
No lru_cache — avoids stale config across hot-reloads and test overrides.
"""

from typing import List
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent   # → backend/


class Settings(BaseSettings):
    # ── Core ──────────────────────────────────────────────────────────────
    APP_NAME: str = "C2 Platform"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # ── Security ──────────────────────────────────────────────────────────
    SECRET_KEY: str = Field(...)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    ACCESS_TOKEN_COOKIE_NAME: str = "access_token"
    ACCESS_TOKEN_COOKIE_SAMESITE: str = "lax"
    ACCESS_TOKEN_COOKIE_SECURE: bool | None = None
    PASSWORD_RESET_TOKEN_TTL_MINUTES: int = 15
    PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV: bool | None = None

    # Bootstrap accounts
    ADMIN_BOOTSTRAP_USERNAME: str | None = None
    ADMIN_BOOTSTRAP_EMAIL: str | None = None
    ADMIN_BOOTSTRAP_PASSWORD: str | None = None
    OPERATOR_BOOTSTRAP_USERNAME: str | None = None
    OPERATOR_BOOTSTRAP_EMAIL: str | None = None
    OPERATOR_BOOTSTRAP_PASSWORD: str | None = None

    # ── Database ──────────────────────────────────────────────────────────
    # Async URL  — postgresql+asyncpg://...   (required)
    DATABASE_URL: str = Field(...)
    # Sync URL   — postgresql+psycopg2://...  (optional; auto-derived if absent)
    SYNC_DATABASE_URL: str | None = None

    # ── CORS ──────────────────────────────────────────────────────────────
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
    ]
    BACKEND_CORS_ORIGIN_REGEX: str = (
        r"^https?://("
        r"localhost"
        r"|127\.0\.0\.1"
        r"|0\.0\.0\.0"
        r"|192\.168\.\d+\.\d+"
        r"|10\.\d+\.\d+\.\d+"
        r"|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+"
        r")(:\d+)?$"
    )

    # ── Rate limiting ─────────────────────────────────────────────────────
    RATE_LIMIT_PER_MINUTE: int = 60

    # ── WebSocket ─────────────────────────────────────────────────────────
    WS_HEARTBEAT_INTERVAL: int = 30

    # ── Logging ───────────────────────────────────────────────────────────
    LOG_LEVEL: str = "INFO"

    # ── Decodio ───────────────────────────────────────────────────────────
    DECODIO_ENABLED: bool = False
    DECODIO_HOST: str = "127.0.0.1"
    DECODIO_PORT: int = 9100
    DECODIO_CONNECT_TIMEOUT_SECONDS: float = 5.0
    DECODIO_READ_TIMEOUT_SECONDS: float = 45.0
    DECODIO_HEARTBEAT_INTERVAL_SECONDS: int = 15
    DECODIO_ACK_TIMEOUT_SECONDS: float = 8.0
    DECODIO_RECONNECT_MAX_SECONDS: int = 60

    # ── TCP listener ──────────────────────────────────────────────────────
    bootstrap_servers: bool = True
    TCP_LISTENER_HOST: str = "0.0.0.0"
    TCP_LISTENER_PORT: int = 9300
    TCP_LISTENER_IDLE_TIMEOUT_SECONDS: int = 2
    TCP_LISTENER_MAX_LINE_BYTES: int = 16384
    TCP_LISTENER_ENABLED: bool = True

    # ── CRFS ──────────────────────────────────────────────────────────────
    CRFS_ENABLED: bool = False
    CRFS_HOST: str = "0.0.0.0"
    CRFS_PORT: int = 9400
    CRFS_IDLE_TIMEOUT_SECONDS: int = 30
    CRFS_MAX_MESSAGE_BYTES: int = 1048576
    CRFS_LENGTH_ENDIAN: str = "big"
    CRFS_SIGNAL_POWER_ALERT_THRESHOLD: float = -45.0
    CRFS_AOA_DELTA_ALERT_THRESHOLD_DEG: float = 20.0

    # ── Redis / streaming ─────────────────────────────────────────────────
    REDIS_URL: str | None = None
    CRFS_REDIS_STREAM: str = "crfs.events"

    # ── Validators ────────────────────────────────────────────────────────

    @model_validator(mode="after")
    def apply_defaults_and_validate(self):
        is_dev = self.ENVIRONMENT.lower() == "development"

        if self.ACCESS_TOKEN_COOKIE_SECURE is None:
            self.ACCESS_TOKEN_COOKIE_SECURE = not is_dev

        if self.PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV is None:
            self.PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV = is_dev

        if not is_dev and not self.REDIS_URL:
            raise ValueError(
                "REDIS_URL must be set outside development for secure token revocation"
            )

        # Guard: DATABASE_URL must use asyncpg driver
        if not self.DATABASE_URL.startswith("postgresql+asyncpg://"):
            raise ValueError(
                f"DATABASE_URL must use postgresql+asyncpg:// driver. Got: {self.DATABASE_URL!r}\n"
                "Fix backend/.env: DATABASE_URL=postgresql+asyncpg://c2user:postgres@localhost:5432/c2db"
            )

        # Guard: reject Docker-internal hostnames — backend runs on host machine
        import os
        is_docker = os.path.exists("/.dockerenv") or os.path.exists("/run/.containerenv")
        if not is_docker:
            for bad in ("@c2_postgres:", "@postgres:", "@db:"):
                if bad in self.DATABASE_URL:
                    raise ValueError(
                        f"DATABASE_URL contains Docker-internal hostname {bad!r}. "
                        "The backend runs on the host machine — use @localhost:5432 instead.\n"
                        "Fix backend/.env: DATABASE_URL=postgresql+asyncpg://c2user:postgres@localhost:5432/c2db"
                    )

        return self

    class Config:
        env_file = str(BASE_DIR / ".env")
        env_file_encoding = "utf-8"
        extra = "ignore"


# Single module-level instance — no lru_cache to avoid stale config
settings = Settings()

# Startup debug output — visible in uvicorn logs
print(f"[config] ENVIRONMENT  : {settings.ENVIRONMENT}")
print(f"[config] DATABASE_URL : {settings.DATABASE_URL}")
print(f"[config] SYNC_DB_URL  : {settings.SYNC_DATABASE_URL or '(will be derived from DATABASE_URL)'}")
print(f"[config] REDIS_URL    : {settings.REDIS_URL or '(not set)'}")
