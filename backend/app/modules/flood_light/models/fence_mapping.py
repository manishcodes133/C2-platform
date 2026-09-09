"""
FenceZoneLightGroupMapping SQLAlchemy model.

Configurable association between an electric fence zone and a flood light group.
When a fence intrusion is detected in a zone, the C2 platform automatically
activates the corresponding flood light group.

This enables the fence → flood light automation workflow:
  Fence Sensor → Fence Event → FenceZoneLightGroupMapping → MQTT Group Command
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    String,
    TIMESTAMP,
    UniqueConstraint,
    Index,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class FenceZoneLightGroupMapping(Base):
    """
    Links a fence zone (identified by asset_id of the fence or a zone label)
    to a FloodLightGroup on a specific gateway.

    When enabled, any intrusion event on ``fence_asset_id`` / ``fence_zone_label``
    will trigger a GROUP ON command to the associated FloodLightGroup.

    ``fence_asset_id`` — UUID of the Asset (electric fence asset) from the
                         existing ``assets`` table.  Can be NULL if using
                         ``fence_zone_label`` instead.
    ``fence_zone_label`` — Free-form string zone identifier (e.g. "ZONE-NORTH-01").
                           Used when the zone is not linked to a specific asset.
    """

    __tablename__ = "fence_zone_light_group_mappings"
    __table_args__ = (
        UniqueConstraint(
            "fence_asset_id",
            "light_group_id",
            name="uq_fence_zone_light_group_asset",
        ),
        Index("ix_fzlgm_fence_asset_id", "fence_asset_id"),
        Index("ix_fzlgm_light_group_id", "light_group_id"),
        Index("ix_fzlgm_fence_zone_label", "fence_zone_label"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Fence zone reference — one of these must be set
    fence_asset_id = Column(
        UUID(as_uuid=True),
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=True,
    )
    fence_zone_label = Column(String(128), nullable=True)

    # Target flood light group
    light_group_id = Column(
        UUID(as_uuid=True),
        ForeignKey("flood_light_groups.id", ondelete="CASCADE"),
        nullable=False,
    )

    # Whether this mapping is active (can be toggled without deleting)
    enabled = Column(Boolean, nullable=False, default=True)

    # Optional: auto-off after intrusion clears
    auto_off_on_clear = Column(Boolean, nullable=False, default=False)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    light_group = relationship("FloodLightGroup", back_populates="fence_mappings")

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<FenceZoneLightGroupMapping("
            f"fence_asset={self.fence_asset_id}, "
            f"label={self.fence_zone_label!r}, "
            f"group={self.light_group_id})>"
        )
