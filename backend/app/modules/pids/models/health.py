"""PIDS device health snapshots (one row per event/state transition)."""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSSensorHealth(Base):
    """
    Denormalised snapshot of a device's health at a point in time.

    Written on:
      * NM_MT_COMM_STAT unsolicited updates
      * NM_MT_DIAG_ALARM(S) — bit summary
    """

    __tablename__ = "pids_sensor_health"
    __table_args__ = (
        Index("ix_pids_sensor_health_device_id", "device_id"),
        Index("ix_pids_sensor_health_at", "at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="CASCADE"),
        nullable=False,
    )
    at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    is_connected = Column(Boolean, nullable=False, default=False)
    side_a_fault = Column(Boolean, nullable=False, default=False)
    side_b_fault = Column(Boolean, nullable=False, default=False)
    active_diag_count = Column(Integer, nullable=False, default=0)
    active_sensor_count = Column(Integer, nullable=False, default=0)

    # "healthy" | "warning" | "offline" | "alarm" | "maintenance"
    status = Column(String(16), nullable=False, default="offline")

    detail = Column(JSONB, nullable=False, default=dict)

    device = relationship("PIDSDevice", back_populates="health_samples")
