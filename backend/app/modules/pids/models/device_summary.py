"""PIDS device runtime summary state."""

from __future__ import annotations
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    TIMESTAMP,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSDeviceSummary(Base):
    """
    The current live runtime summary of a Device's health and comm status.
    Updated by NM_MT_DEVC_SMRY and NM_MT_COMM_STAT.
    Only one row exists per Device.
    """
    __tablename__ = "pids_device_summaries"
    __table_args__ = (
        Index("ix_pids_device_summaries_device_id", "device_id"),
        {"comment": "Latest device summary received from the SDK."}
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="CASCADE"),
        nullable=False,
        unique=True
    )

    is_connected = Column(Boolean, nullable=False, default=False, comment="Derived from NM_MT_COMM_STAT nCommStat flag.")
    side_a_fault = Column(Boolean, nullable=False, default=False)
    side_b_fault = Column(Boolean, nullable=False, default=False)
    comm_fail = Column(Boolean, nullable=False, default=False)
    critical_diag = Column(Boolean, nullable=False, default=False)
    warning_diag = Column(Boolean, nullable=False, default=False)
    enclosure_tamper = Column(Boolean, nullable=False, default=False)

    last_protocol_update = Column(TIMESTAMP(timezone=True), server_default=func.now(), comment="Timestamp of the most recent COMM_STAT or DEVC_SMRY heartbeat.")
    updated_at = Column(
        TIMESTAMP(timezone=True), 
        server_default=func.now(), 
        onupdate=func.now()
    )

    device = relationship("PIDSDevice", back_populates="device_summary")
