"""
FloodLight SQLAlchemy model.

Represents an individual floodlight managed by a ModEdge gateway.
Compact MQTT telemetry fields are mapped to human-readable column names:

  MQTT compact → Column
  ─────────────────────
  id            → light_id  (string label, e.g. "L1")
  p             → power
  b             → brightness_pct
  m             → mode
  f.en          → fencing_enabled
  f.tr          → fencing_triggered
  f.td          → fencing_trigger_duration_s
  s.mot         → motion_detected
  s.occ         → occupancy
  s.age         → motion_age_s
  flt           → fault
  ts            → last_telemetry_at
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    TIMESTAMP,
    UniqueConstraint,
    Index,
)
from sqlalchemy.dialects.postgresql import UUID
# from sqlalchemy.orm import relationship
from sqlalchemy.orm import relationship, backref

from sqlalchemy.sql import func

from app.database import Base


class FloodLight(Base):
    """
    An individual floodlight connected to a ModEdge gateway.

    ``(gateway_id, light_id)`` is unique — ``light_id`` is the string identifier
    used in MQTT topics (e.g. "L1") and in group member lists.
    """

    __tablename__ = "flood_lights"
    __table_args__ = (
        UniqueConstraint("gateway_id", "light_id", name="uq_flood_lights_gw_light"),
        Index("ix_flood_lights_gateway_id", "gateway_id"),
        Index("ix_flood_lights_fault", "fault"),
    )

    # id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # # Parent gateway
    # gateway_id = Column(

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Link to the Asset Management record (nullable — lights can also
    # auto-provision from live MQTT telemetry without an Asset Management entry)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=True, unique=True)

    # Parent gateway
    gateway_id = Column(
        UUID(as_uuid=True),
        ForeignKey("flood_light_gateways.id", ondelete="CASCADE"),
        nullable=False,
    )

    # MQTT light identifier (e.g. "L1", "L2")
    light_id = Column(String(64), nullable=False)

    # Human-readable name (editable)
    name = Column(String(255), nullable=False, default="")

    # ── Telemetry fields (mapped from compact MQTT payload) ────────────────────

    # p — power state
    power = Column(Boolean, nullable=True)

    # b — brightness percentage (0–100)
    brightness_pct = Column(Integer, nullable=True)

    # m — mode (integer from spec)
    mode = Column(Integer, nullable=True)

    # f.en — automatic fencing enabled
    fencing_enabled = Column(Boolean, nullable=True)

    # f.tr — fencing currently triggered
    fencing_triggered = Column(Boolean, nullable=True)

    # f.td — fencing trigger duration in seconds
    fencing_trigger_duration_s = Column(Integer, nullable=True)

    # s.mot — motion detected
    motion_detected = Column(Boolean, nullable=True)

    # s.occ — occupancy state
    occupancy = Column(Boolean, nullable=True)

    # s.age — seconds since last motion
    motion_age_s = Column(Integer, nullable=True)

    # flt — fault flag
    fault = Column(Boolean, nullable=False, default=False)

    # ts — last telemetry timestamp from gateway (Unix ms or ISO)
    last_telemetry_at = Column(TIMESTAMP(timezone=True), nullable=True)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # # Relationships
    # gateway = relationship("FloodLightGateway", back_populates="lights")

    # Relationships
    gateway = relationship("FloodLightGateway", back_populates="lights")
    asset = relationship("Asset", backref=backref("flood_light", passive_deletes=True))

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<FloodLight(id={self.id}, light_id={self.light_id!r}, "
            f"power={self.power}, brightness={self.brightness_pct})>"
        )
