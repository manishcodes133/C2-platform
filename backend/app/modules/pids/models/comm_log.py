"""PIDS communication log — TCP session and NM communication events."""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    ForeignKey,
    Index,
    String,
    TIMESTAMP,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSCommunicationLog(Base):
    """
    A single communication event.

    Types (``event_type``):
      * NM_CONNECTED       — TCP session established with NM
      * NM_DISCONNECTED    — TCP session closed (with reason in ``detail``)
      * NM_HEARTBEAT       — loopback echoed
      * DEVICE_CONNECTED   — NM reports device connected (COMM_STAT)
      * DEVICE_DISCONNECTED — NM reports device offline
      * SIDE_FAULT         — Side A/B fault flag transitioned
    """

    __tablename__ = "pids_communication_logs"
    __table_args__ = (
        Index("ix_pids_comm_logs_at", "at"),
        Index("ix_pids_comm_logs_event_type", "event_type"),
        Index("ix_pids_comm_logs_device_id", "device_id"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # NM identity — always set
    network_manager_id = Column(String(32), nullable=False)   # e.g. "1"

    # Device is only set for per-device events
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="SET NULL"),
        nullable=True,
    )

    event_type = Column(String(32), nullable=False)
    message = Column(Text, nullable=True)
    detail = Column(JSONB, nullable=False, default=dict)

    at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    device = relationship("PIDSDevice", back_populates="comm_logs")
