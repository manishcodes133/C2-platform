"""Door endpoints — the physical access points shown in the operator panel.

FaceChk AMS exposes no door inventory and no relay/lock command API; a device
only ever appears as a ``device_name`` string inside a punch row. So the door
is owned here, and ``facechk_device_name`` is the join key that lets an
incoming punch resolve to a door, a zone and a building.

Lock state is authoritative in this table (the "local DB state" model): a
LOCK/UNLOCK command mutates these columns and writes an audit row. When a real
controller becomes available, ``DoorService._dispatch`` is the single seam that
needs to call it — nothing else in the module changes.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base

# Derived door status vocabulary, matching the frontend DoorStatus union.
STATUS_LOCKED = "LOCKED"
STATUS_UNLOCKED = "UNLOCKED"
STATUS_OPEN = "OPEN"
STATUS_ALARM = "ALARM"
STATUS_OFFLINE = "OFFLINE"


class AccessDoor(Base):
    """A single controlled door / gate / turnstile."""

    __tablename__ = "access_doors"
    __table_args__ = (
        UniqueConstraint("code", name="uq_access_doors_code"),
        UniqueConstraint(
            "facechk_device_name", name="uq_access_doors_facechk_device"
        ),
        Index("ix_access_doors_zone", "zone_id"),
        Index("ix_access_doors_building", "building_id"),
        Index("ix_access_doors_online", "online"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Stable operator-facing key, e.g. "ac-001".
    code = Column(String(64), nullable=False)
    name = Column(String(255), nullable=False)

    # ── Placement ────────────────────────────────────────────────────────────
    building_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_buildings.id", ondelete="SET NULL"),
        nullable=True,
    )
    floor_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_floors.id", ondelete="SET NULL"),
        nullable=True,
    )
    zone_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_zones.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Position of the door dot on the floor-plan preview, in percent (0..100).
    floor_x = Column(Float, nullable=True)
    floor_y = Column(Float, nullable=True)

    # ── FaceChk binding ──────────────────────────────────────────────────────
    # Matches ``device_name`` / ``in_device`` / ``out_device`` in punch rows.
    facechk_device_name = Column(String(255), nullable=True)

    # ── Live state (authoritative here) ──────────────────────────────────────
    lock_state = Column(String(16), nullable=False, default=STATUS_LOCKED)
    door_sensor = Column(String(16), nullable=False, default="CLOSED")
    tamper = Column(Boolean, nullable=False, default=False)
    forced = Column(Boolean, nullable=False, default=False)
    online = Column(Boolean, nullable=False, default=False)
    battery_pct = Column(Integer, nullable=False, default=0)

    # ── Hardware facts ───────────────────────────────────────────────────────
    camera = Column(Boolean, nullable=False, default=False)
    ip_address = Column(String(64), nullable=True)
    firmware = Column(String(32), nullable=True)
    hardware_id = Column(String(64), nullable=True)
    model = Column(String(64), nullable=True)

    # ── Soft-delete & Sync status ────────────────────────────────────────────
    is_active = Column(Boolean, nullable=False, default=True)
    sync_status = Column(String(64), nullable=True, default="synced")
    synced_at = Column(TIMESTAMP(timezone=True), nullable=True)
    admin_asset_id = Column(UUID(as_uuid=True), nullable=True)

    # ── Policy ───────────────────────────────────────────────────────────────
    auto_lock_sec = Column(Integer, nullable=False, default=5)
    hold_open_sec = Column(Integer, nullable=False, default=10)
    access_level = Column(Integer, nullable=False, default=1)

    # ── Last observed access (denormalised from access_events for the list) ──
    last_auth_method = Column(String(16), nullable=False, default="CARD")
    last_access_at = Column(TIMESTAMP(timezone=True), nullable=True)
    last_user_name = Column(String(255), nullable=True)
    last_user_id = Column(String(128), nullable=True)

    # Heartbeat — drives the ``online`` rollup when a real controller reports in.
    last_seen_at = Column(TIMESTAMP(timezone=True), nullable=True)

    extra_data = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    building = relationship("AccessBuilding", back_populates="doors")
    floor = relationship("AccessFloor", back_populates="doors")
    zone = relationship("AccessZone", back_populates="doors")
    events = relationship(
        "AccessEvent",
        back_populates="door",
        cascade="all, delete-orphan",
    )

    # ── Derived status ───────────────────────────────────────────────────────
    @property
    def status(self) -> str:
        """Single source of truth for the badge shown in the door list.

        Precedence is deliberate: an offline door reports OFFLINE even if its
        last known lock state was LOCKED, because that state is stale and an
        operator must not read it as a live assurance.
        """
        if not self.online:
            return STATUS_OFFLINE
        if self.tamper or self.forced:
            return STATUS_ALARM
        if self.door_sensor == "OPEN":
            return STATUS_OPEN
        if self.lock_state == STATUS_UNLOCKED:
            return STATUS_UNLOCKED
        return STATUS_LOCKED

    @property
    def in_alarm(self) -> bool:
        return self.status == STATUS_ALARM

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessDoor(code={self.code!r}, status={self.status})>"
