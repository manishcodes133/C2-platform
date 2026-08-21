"""
FloodLightGroup SQLAlchemy model.

Represents a logical group (zone) of floodlights managed by a ModEdge gateway.
Groups support asynchronous MQTT provisioning — the provisioning_status field
tracks the multi-step process:

  in_progress → success | partial | failed

Provisioning progress fields mirror the MQTT group state response:
  members_requested, members_done, members_failed, pending, progress_pct
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    ForeignKey,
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


class FloodLightGroup(Base):
    """
    A named group (zone) of floodlights on a ModEdge gateway.

    ``(gateway_id, group_id)`` is unique.
    ``members`` is a JSONB list of light_id strings (e.g. ["L1", "L2", "L3"]).
    ``provisioning_status`` tracks async MQTT provisioning:
      "pending" | "in_progress" | "success" | "partial" | "failed"
    """

    __tablename__ = "flood_light_groups"
    __table_args__ = (
        UniqueConstraint("gateway_id", "group_id", name="uq_fl_groups_gw_group"),
        Index("ix_fl_groups_gateway_id", "gateway_id"),
        Index("ix_fl_groups_provisioning_status", "provisioning_status"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Parent gateway
    gateway_id = Column(
        UUID(as_uuid=True),
        ForeignKey("flood_light_gateways.id", ondelete="CASCADE"),
        nullable=False,
    )

    # MQTT group identifier (e.g. "G1")
    group_id = Column(String(64), nullable=False)

    # Human-readable name (editable by operator)
    name = Column(String(255), nullable=False, default="")

    # List of light_id strings that belong to this group
    # e.g. ["L1", "L2", "L3"]
    members = Column(JSONB, nullable=False, default=list)

    # ── Provisioning state ────────────────────────────────────────────────────
    # "pending" | "in_progress" | "success" | "partial" | "failed"
    provisioning_status = Column(String(16), nullable=False, default="pending")

    # Live group state from MQTT group state message
    active_member_count = Column(Integer, nullable=True)

    # Provisioning progress counters (from MQTT group provisioning response)
    members_requested = Column(Integer, nullable=True)
    members_done = Column(Integer, nullable=True)
    members_failed = Column(Integer, nullable=True)
    pending = Column(Integer, nullable=True)
    progress_pct = Column(Integer, nullable=True)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    gateway = relationship("FloodLightGateway", back_populates="groups")
    fence_mappings = relationship(
        "FenceZoneLightGroupMapping",
        back_populates="light_group",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<FloodLightGroup(id={self.id}, group_id={self.group_id!r}, "
            f"members={self.members}, status={self.provisioning_status})>"
        )
