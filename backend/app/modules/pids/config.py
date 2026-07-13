"""
PIDS module configuration.

Values are read from environment variables at import time; sensible defaults
match the Senstar simulator listening on localhost:850 with Unit ID 1.
"""

from __future__ import annotations

from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent

class PIDSSettings(BaseSettings):
    """Runtime configuration for the PIDS NMI client."""

    enabled: bool = Field(True, validation_alias="PIDS_ENABLED")
    host: str = Field("127.0.0.1", validation_alias="PIDS_NM_HOST")
    unit_id: int = Field(1, validation_alias="PIDS_NM_UNIT_ID", ge=1, le=10)
    connect_timeout_seconds: float = Field(5.0, validation_alias="PIDS_CONNECT_TIMEOUT")
    heartbeat_interval_seconds: float = Field(10.0, validation_alias="PIDS_HEARTBEAT_INTERVAL")
    heartbeat_ack_timeout_seconds: float = Field(8.0, validation_alias="PIDS_HEARTBEAT_ACK_TIMEOUT")
    reconnect_min_seconds: float = Field(1.0, validation_alias="PIDS_RECONNECT_MIN")
    reconnect_max_seconds: float = Field(30.0, validation_alias="PIDS_RECONNECT_MAX")
    read_buffer_bytes: int = Field(65536, validation_alias="PIDS_READ_BUFFER_BYTES")
    initial_devc_query_delay_seconds: float = Field(1.0, validation_alias="PIDS_INITIAL_QUERY_DELAY")

    @property
    def port(self) -> int:
        # Senstar NMI: TCP port = 849 + Unit ID (Unit ID 1..10 → 850..859).
        return 849 + self.unit_id

    model_config = {
        "env_file": str(BASE_DIR / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True
    }


def load_settings() -> PIDSSettings:
    return PIDSSettings()


settings = load_settings()

