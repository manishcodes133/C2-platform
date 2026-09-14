"""
FloodLightGateway SQLAlchemy model.

Represents a ModEdge Floodlight Gateway registered in the C2 Platform.
Keyed by (site_id, gateway_id) which are the path segments in the MQTT topic:
  DYNASAS/lighting/{site_id}/{gateway_id}/...
"""

from __future__ import annotations

import uuid

# from sqlalchemy import (
#     Boolean,
#     Column,
#     Float,
#     Integer,
#     String,
#     TIMESTAMP,
#     UniqueConstraint,
#     Index,
# )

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

from sqlalchemy.dialects.postgresql import JSONB, UUID
# from sqlalchemy.orm import relationship
from sqlalchemy.orm import relationship, backref

from sqlalchemy.sql import func

from app.database import Base


class FloodLightGateway(Base):
    """
    A ModEdge Floodlight Gateway.

    ``site_id`` + ``gateway_id`` must be unique and match the MQTT topic structure.
    The ``reporting_config`` JSONB column stores the full reporting configuration
    as defined in the MQTT spec:
      { fmt, co, lp_ms, chg_pct, gw_ms, grp_ms }
    """

    __tablename__ = "flood_light_gateways"
    __table_args__ = (
        UniqueConstraint("site_id", "gateway_id", name="uq_fl_gateways_site_gw"),
        Index("ix_fl_gateways_status", "status"),
        Index("ix_fl_gateways_site_id", "site_id"),
    )

    # id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # # MQTT topic identity
    # site_id = Column(String(128), nullable=False)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Link to the Asset Management record (nullable — gateways can also
    # auto-register from live MQTT traffic without an Asset Management entry)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=True, unique=True)

    # MQTT topic identity
    site_id = Column(String(128), nullable=False)

    gateway_id = Column(String(128), nullable=False)

    # Human-readable label (editable by operator)
    name = Column(String(255), nullable=False, default="")

    # Max number of lights/channels this box supports (set by operator)
    channel_count = Column(Integer, nullable=True)

    # Connectivity state: "online" | "offline" | "unknown"
    status = Column(String(16), nullable=False, default="unknown")

    # Telemetry from gateway status message
    uptime_s = Column(Integer, nullable=True)
    num_lights = Column(Integer, nullable=True)
    num_groups = Column(Integer, nullable=True)

    # fmt field from MQTT spec (0 = compact, 1 = full)
    telemetry_format = Column(Integer, nullable=True, default=0)

    # Full reporting configuration payload:
    # { fmt, co, lp_ms, chg_pct, gw_ms, grp_ms }
    reporting_config = Column(JSONB, nullable=False, default=dict)

    # Auto-registration: True if gateway was registered automatically from MQTT
    auto_registered = Column(Boolean, nullable=False, default=False)

    last_seen_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # # Relationships
    # lights = relationship(
    #     "FloodLight",
    #     back_populates="gateway",
    #     cascade="all, delete-orphan",
    # )

    # Relationships
    asset = relationship("Asset", backref=backref("flood_light_gateway", passive_deletes=True))

    lights = relationship(
        "FloodLight",
        back_populates="gateway",
        cascade="all, delete-orphan",
    )

    groups = relationship(
        "FloodLightGroup",
        back_populates="gateway",
        cascade="all, delete-orphan",
    )
    commands = relationship(
        "FloodLightCommand",
        back_populates="gateway",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<FloodLightGateway(id={self.id}, "
            f"site={self.site_id!r}, gw={self.gateway_id!r}, "
            f"status={self.status})>"
        )
