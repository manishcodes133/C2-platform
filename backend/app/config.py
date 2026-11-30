"""
config.py
=========

Loads all settings from backend/.env via pydantic-settings.

No lru_cache — avoids stale config across hot-reloads and test overrides.
"""

from pathlib import Path
from typing import List
from uuid import UUID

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

    # Installation licensing: verification keys only; never configure private keys here.
    LICENSE_ORGANIZATION_ID: str = ""
    LICENSE_PUBLIC_KEYS: dict[str, str] = Field(default_factory=dict)
    LICENSE_MACHINE_AGENT_URL: str = "http://host.docker.internal:8766/identity"
    LICENSE_MACHINE_AGENT_SECRET_FILE: str = "/run/secrets/c2_machine_agent"

    # Explicit origins plus pinned destination addresses; empty means deny proxying.
    VMS_PROXY_ALLOWED_ORIGINS: list[str] = Field(default_factory=list)
    VMS_PROXY_ALLOWED_IPS: list[str] = Field(default_factory=list)
    VMS_PROXY_CA_CERT_FILE: str | None = None

    # Native (C2-managed) ONVIF/RTSP cameras: networks (CIDR, JSON list) the
    # backend may connect to. Empty means every native camera target is denied.
    # Example: NATIVE_CAMERA_ALLOWED_NETWORKS=["192.168.10.0/24"]
    NATIVE_CAMERA_ALLOWED_NETWORKS: list[str] = Field(default_factory=list)
    NATIVE_CAMERA_PROBE_TIMEOUT_SECONDS: float = Field(default=5.0, gt=0, le=30)

    DATABASE_PASSWORD_FILE: str | None = None
    REDIS_PASSWORD_FILE: str | None = None

    APP_NAME: str = "C2 Platform"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # -----------------------------------------------------------------------
    # Security
    # -----------------------------------------------------------------------

    SECRET_KEY: str = ""
    SECRET_KEY_FILE: str | None = None
    SOFTWARE_AGREEMENT_RECEIPT_KEY_FILE: str | None = None

    ALGORITHM: str = "HS256"

    ACCESS_TOKEN_EXPIRE_MINUTES: int = 2880

    ACCESS_TOKEN_COOKIE_NAME: str = "access_token"
    ACCESS_TOKEN_COOKIE_SAMESITE: str = "lax"
    ACCESS_TOKEN_COOKIE_SECURE: bool | None = None

    # Optional directory authentication. Keys are existing C2 user UUIDs.
    # Keep mappings when disabling LDAP so linked accounts fail closed.
    LDAP_ENABLED: bool = False
    LDAP_HOST: str = ""
    LDAP_PORT: int = Field(default=636, ge=1, le=65535)
    LDAP_USE_STARTTLS: bool = False
    LDAP_CA_CERT_FILE: str | None = None
    LDAP_TIMEOUT_SECONDS: int = Field(default=5, ge=1, le=30)
    LDAP_SESSION_MAX_MINUTES: int = Field(default=15, ge=1, le=60)
    LDAP_USER_DNS: dict[str, str] = Field(default_factory=dict)

    # Browser SSO links map existing C2 UUIDs to immutable provider identities.
    SSO_PUBLIC_API_URL: str = ""
    SSO_FRONTEND_URL: str = ""
    SSO_SESSION_MAX_MINUTES: int = Field(default=15, ge=1, le=60)
    ENTRA_ENABLED: bool = False
    ENTRA_TENANT_ID: str = ""
    ENTRA_CLIENT_ID: str = ""
    ENTRA_CLIENT_SECRET_FILE: str | None = None
    ENTRA_USER_OBJECT_IDS: dict[str, str] = Field(default_factory=dict)
    WINDOWS_SSO_ENABLED: bool = False
    WINDOWS_SERVICE_PRINCIPAL: str = ""
    WINDOWS_KEYTAB_FILE: str | None = None
    WINDOWS_USER_PRINCIPALS: dict[str, str] = Field(default_factory=dict)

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

    # Shared secret some DF sources (e.g. the Intelli RF simulator, RF_TCP_TOKEN) require:
    # the client must send it followed by LF right after connecting. Empty = send nothing.
    DF_TCP_TOKEN: str = ""

    # DF stream server: clients connecting here receive DF data as JSON lines
    DF_STREAM_ENABLED: bool = True
    DF_STREAM_HOST: str = "0.0.0.0"
    DF_STREAM_PORT: int = 9500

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

    MQTT_BROKER_HOST: str = "192.168.1.110"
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

        from app.core.sso_config import validate_sso_config
        validate_sso_config(self)

        normalized_dns = {}
        for user_id, dn in self.LDAP_USER_DNS.items():
            key = str(UUID(user_id))
            if key in normalized_dns or not dn.strip() or "\x00" in dn:
                raise ValueError("LDAP_USER_DNS requires unique UUID keys and nonempty DNs")
            normalized_dns[key] = dn.strip()
        if len({dn.casefold() for dn in normalized_dns.values()}) != len(normalized_dns):
            raise ValueError("Each directory DN must link to only one C2 user")
        self.LDAP_USER_DNS = normalized_dns
        self.LDAP_HOST = self.LDAP_HOST.strip()
        if self.LDAP_ENABLED and not self.LDAP_HOST:
            raise ValueError("LDAP_ENABLED requires LDAP_HOST")
        if self.LDAP_HOST and any(c in self.LDAP_HOST for c in "/:@ "):
            raise ValueError("LDAP_HOST must be a DNS hostname, without scheme or port")
        if self.LDAP_ENABLED and self.LDAP_CA_CERT_FILE and not Path(self.LDAP_CA_CERT_FILE).is_file():
            raise ValueError("LDAP_CA_CERT_FILE must be a readable mounted CA certificate file")

        if self.SECRET_KEY_FILE:
            self.SECRET_KEY = Path(self.SECRET_KEY_FILE).read_text(encoding='utf-8').strip()
        if not self.SECRET_KEY:
            raise ValueError('A session secret or secret file is required')
        # Secret mounts keep runtime credentials out of image layers and Compose values.
        if self.DATABASE_PASSWORD_FILE:
            from sqlalchemy.engine import make_url
            password = Path(self.DATABASE_PASSWORD_FILE).read_text(encoding='utf-8').strip()
            if not password:
                raise ValueError('Database password file is empty')
            self.DATABASE_URL = make_url(self.DATABASE_URL).set(password=password).render_as_string(hide_password=False)
            if self.SYNC_DATABASE_URL:
                self.SYNC_DATABASE_URL = make_url(self.SYNC_DATABASE_URL).set(password=password).render_as_string(hide_password=False)
        if self.REDIS_PASSWORD_FILE:
            from urllib.parse import urlsplit, urlunsplit, quote
            password = Path(self.REDIS_PASSWORD_FILE).read_text(encoding='utf-8').strip()
            if not password:
                raise ValueError('Redis password file is empty')
            url = urlsplit(self.REDIS_URL)
            host = '[' + url.hostname + ']' if ':' in url.hostname else url.hostname
            self.REDIS_URL = urlunsplit((url.scheme, 'c2_app:' + quote(password, safe='') + '@' + host + ':' + str(url.port or 6379), url.path, '', ''))

        is_dev = self.ENVIRONMENT.lower() == "development"

        # -------------------------------------------------------------------
        # Parse and normalize CORS origins
        # -------------------------------------------------------------------
        origins: list[str] = []
        # An unset legacy alias must not override explicitly configured origins.
        raw_origins = (
            self.CORS_ORIGINS
            if "CORS_ORIGINS" in self.model_fields_set
            else self.BACKEND_CORS_ORIGINS
        )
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
            self.PASSWORD_RESET_EXPOSE_TOKEN_IN_DEV = False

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
from app.core.database_configuration import apply_saved
apply_saved(settings)


# ---------------------------------------------------------------------------
# Startup debug output
# ---------------------------------------------------------------------------

# Connection settings must never be logged (URLs may contain credentials).
