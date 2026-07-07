"""Runtime connection configuration schemas."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ConnectionConfig(BaseModel):
    """Read-only view of the live NMI client configuration."""

    enabled: bool
    host: str
    unit_id: int
    port: int
    heartbeat_interval_seconds: float
    connect_timeout_seconds: float


class ConnectionConfigUpdate(BaseModel):
    """Hot-reconfigure the NMI client.

    Applying a change closes the current TCP session and reconnects using
    the new host/unit-id combination. Callers must have ``pids:configure``.
    """

    host: str | None = Field(default=None, min_length=1, max_length=255)
    unit_id: int | None = Field(default=None, ge=1, le=10)
