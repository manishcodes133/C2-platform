"""
Command correlation Pydantic schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class CommandRead(BaseModel):
    """Command status response."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    request_id: str
    gateway_id: UUID
    target_type: str
    target_id: Optional[str] = None
    command_type: str
    payload: Dict[str, Any] = {}
    status: str
    mqtt_status: Optional[str] = None
    ack_payload: Optional[Dict[str, Any]] = None
    initiated_at: Optional[datetime] = None
    acked_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: Optional[datetime] = None


class CommandIssued(BaseModel):
    """
    Immediate response when a command is accepted by the backend
    and forwarded to the MQTT broker.
    """
    request_id: str
    status: str  # "pending" — gateway ACK has not arrived yet
    message: str
