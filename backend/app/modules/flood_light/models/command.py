"""
FloodLightCommand SQLAlchemy model.

Tracks the lifecycle of every command sent to a ModEdge gateway.
Enables REST-to-MQTT command correlation via request_id.

Lifecycle:
  REST request → generate request_id → publish MQTT command (status: "pending")
               → receive MQTT ack                          (status: "accepted")
               → receive MQTT completion                   (status: "completed" | "partial" | "failed")

MQTT ack statuses (from spec):
  accepted | completed | partial | rejected | failed | reporting_updated | reporting
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    ForeignKey,
    String,
    TIMESTAMP,
    Index,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class FloodLightCommand(Base):
    """
    A command issued to a ModEdge gateway, tracked by request_id.

    ``request_id`` is the unique correlation ID included in both the MQTT
    command payload and the gateway's MQTT acknowledgement response.

    ``status`` lifecycle:
      pending → accepted → completed | partial | rejected | failed
    """

    __tablename__ = "flood_light_commands"
    __table_args__ = (
        Index("ix_fl_commands_request_id", "request_id", unique=True),
        Index("ix_fl_commands_gateway_id", "gateway_id"),
        Index("ix_fl_commands_status", "status"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Unique correlation ID — included in MQTT payload and matched in MQTT ack
    # Format: REQ-L{light_id}-{uuid4_short} or REQ-G{group_id}-{uuid4_short}
    request_id = Column(String(128), nullable=False, unique=True)

    # Parent gateway
    gateway_id = Column(
        UUID(as_uuid=True),
        ForeignKey("flood_light_gateways.id", ondelete="CASCADE"),
        nullable=False,
    )

    # What was commanded: "light" | "group" | "gateway" | "reporting"
    target_type = Column(String(16), nullable=False)

    # The specific target ID (light_id, group_id, or gateway_id string)
    target_id = Column(String(64), nullable=True)

    # Command type: ON | OFF | BRIGHTNESS | FENCING | SENSITIVITY |
    #               HOLD_TIME | FALL_TIME | AUTO_OFF | AUTO_RESUME |
    #               GROUP_PROVISION | GROUP_OPERATE | REPORTING_UPDATE |
    #               GATEWAY_STATUS
    command_type = Column(String(32), nullable=False)

    # Full MQTT payload that was published (for audit/debugging)
    payload = Column(JSONB, nullable=False, default=dict)

    # Command status: pending | accepted | completed | partial | rejected | failed
    status = Column(String(16), nullable=False, default="pending")

    # Raw MQTT ack status string from gateway (preserved as-is)
    mqtt_status = Column(String(32), nullable=True)

    # MQTT ack payload (full ack message for debugging)
    ack_payload = Column(JSONB, nullable=True)

    # Timestamps
    initiated_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    acked_at = Column(TIMESTAMP(timezone=True), nullable=True)
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    # Relationships
    gateway = relationship("FloodLightGateway", back_populates="commands")

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<FloodLightCommand(request_id={self.request_id!r}, "
            f"type={self.command_type!r}, status={self.status!r})>"
        )
