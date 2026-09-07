"""Buildings and floors — the physical GIS inventory for access control.

FaceChk AMS has no concept of a building or a floor plan: its ``office_name``
is a flat label. The C2 map needs lat/lng anchored buildings that own floors,
and floors that own doors, so both live here.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    TIMESTAMP,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class AccessBuilding(Base):
    """A physical block/building rendered as a marker on the Leaflet map."""

    __tablename__ = "access_buildings"
    __table_args__ = (
        UniqueConstraint("code", name="uq_access_buildings_code"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Stable operator-facing key, e.g. "bld-A" — the frontend uses this as its
    # building id so seeded data keeps working across re-deploys.
    code = Column(String(64), nullable=False)
    name = Column(String(255), nullable=False)

    # Site code shown in the marker popup, e.g. "BLD-01"
    site_code = Column(String(64), nullable=True)

    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    coordinates = Column(JSONB, nullable=True)

    # Optional link to the platform-wide Asset registry
    asset_id = Column(UUID(as_uuid=True), nullable=True)

    # FaceChk ``office_name`` this building corresponds to, when the customer
    # models one office per block. Used to scope attendance pulls.
    facechk_office_name = Column(String(255), nullable=True)

    position = Column(Integer, nullable=False, default=0)
    extra_data = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    floors = relationship(
        "AccessFloor",
        back_populates="building",
        cascade="all, delete-orphan",
        order_by="AccessFloor.position",
    )
    doors = relationship("AccessDoor", back_populates="building")

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessBuilding(code={self.code!r}, name={self.name!r})>"


class AccessFloor(Base):
    """A floor inside a building. Doors carry ``floor_x``/``floor_y`` so the
    floor-plan preview can place a dot per device without a second table."""

    __tablename__ = "access_floors"
    __table_args__ = (
        UniqueConstraint("code", name="uq_access_floors_code"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # e.g. "bld-A-gf"
    code = Column(String(64), nullable=False)
    label = Column(String(128), nullable=False)          # "Ground Floor"

    building_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_buildings.id", ondelete="CASCADE"),
        nullable=False,
    )

    position = Column(Integer, nullable=False, default=0)

    # Optional raster/vector floor plan served by the platform's asset store.
    floor_plan_url = Column(String(512), nullable=True)

    extra_data = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    building = relationship("AccessBuilding", back_populates="floors")
    doors = relationship("AccessDoor", back_populates="floor")

    @property
    def floor_name(self) -> str:
        return self.label

    @property
    def floor_number(self) -> int:
        return self.position

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessFloor(code={self.code!r}, label={self.label!r})>"
