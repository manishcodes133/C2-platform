"""PIDS device (sensor/processor) table."""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    Integer,
    String,
    TIMESTAMP,
    UniqueConstraint,
    Index,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSDevice(Base):
    """
    A Senstar device discovered from NM_MT_DEVC_TYPE.

    ``network_manager_id`` + ``address`` uniquely identifies a device on a
    given NM. ``address = 0`` is the Network Controller virtual device.
    """

    __tablename__ = "pids_devices"
    __table_args__ = (
        UniqueConstraint(
            "network_manager_id", "address", name="uq_pids_devices_nm_addr"
        ),
        Index("ix_pids_devices_status", "status"),
        Index("ix_pids_devices_family", "family"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Origin
    network_manager_id = Column(Integer, nullable=False, default=1)   # NM Unit ID
    asset_id = Column(UUID(as_uuid=True), nullable=True)              # Link to physical Asset
    address = Column(Integer, nullable=False)                         # 0..127

    # Identity
    name = Column(String(255), nullable=False)
    device_type_code = Column(Integer, nullable=False)                # e.g. 0x212
    family = Column(String(32), nullable=False)                       # "silver" ...
    model = Column(String(64), nullable=False)                        # e.g. "LM100"

    # Capacity (from DEVC_TYPE response)
    diag_alarm_count = Column(Integer, nullable=False, default=0)
    sensor_alarm_count = Column(Integer, nullable=False, default=0)
    control_point_count = Column(Integer, nullable=False, default=0)

    # Communication (from COMM_STAT)
    is_connected = Column(Boolean, nullable=False, default=False)
    side_a_fault = Column(Boolean, nullable=False, default=False)
    side_b_fault = Column(Boolean, nullable=False, default=False)

    # Denormalised status for the enterprise table
    #  "healthy" | "warning" | "offline" | "alarm" | "maintenance"
    status = Column(String(16), nullable=False, default="offline")

    # Database version (from DB_VERSION); 0xFFFF => not applicable
    db_version = Column(Integer, nullable=True)

    # Geo placement (populated via Configuration page)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)

    # Optional zone binding
    zone_id = Column(UUID(as_uuid=True), nullable=True)

    # Free-form metadata (firmware, processor, notes …)
    extra_data = Column(JSONB, nullable=False, default=dict)

    # Timestamps
    first_seen_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    last_seen_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    last_communication_at = Column(TIMESTAMP(timezone=True), nullable=True)
    last_alarm_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    alarms = relationship(
        "PIDSAlarm",
        back_populates="device",
        cascade="all, delete-orphan",
    )
    health_samples = relationship(
        "PIDSSensorHealth",
        back_populates="device",
        cascade="all, delete-orphan",
    )
    comm_logs = relationship(
        "PIDSCommunicationLog",
        back_populates="device",
        cascade="all, delete-orphan",
    )
    points = relationship(
        "PIDSPoint",
        back_populates="device",
        cascade="all, delete-orphan",
    )
    device_summary = relationship(
        "PIDSDeviceSummary",
        back_populates="device",
        uselist=False,
        cascade="all, delete-orphan",
    )
    state_events = relationship(
        "PIDSStateEvent",
        back_populates="device",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:                             # pragma: no cover
        return (
            f"<PIDSDevice(id={self.id}, addr={self.address}, "
            f"model={self.model!r}, status={self.status})>"
        )
