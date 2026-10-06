"""Context builder — assembles the per-event evaluation dict.

Only the sections a rule's graph actually references get resolved from the
database (see ``required_context_sections``), so a rule that only checks
``payload.reason`` never queries buildings/devices/floors. Device
resolution tries ``AccessDoor`` first (the access-control inventory) and
falls back to the platform-wide ``Asset`` table, since "device" in this
codebase isn't a single table.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Asset
from app.modules.access_control.models.building import AccessBuilding, AccessFloor
from app.modules.access_control.models.door import AccessDoor

from .counters import get_counts
from .events import Event

# Never add secrets/tokens here — this is the entire surface exposed under
# context["settings"]["public"], readable by every rule's condition/template.
_PUBLIC_SETTINGS_ALLOWLIST: tuple[str, ...] = (
    "ENVIRONMENT",
    "CRFS_SIGNAL_POWER_ALERT_THRESHOLD",
    "CRFS_AOA_DELTA_ALERT_THRESHOLD_DEG",
    "MQTT_CORRELATION_TIME_WINDOW_MINUTES",
)


def required_context_sections(graph: dict[str, Any]) -> set[str]:
    """Cheap heuristic: which of device/building/floor/stats does this graph touch?

    Scans the serialized graph for '<section>.' substrings — both field refs
    (``{"ref": "building.name"}``) and templates (``"{{ device.name }}"``)
    contain them. A false positive just costs an unneeded lookup; it never
    causes a missed one.
    """
    blob = json.dumps(graph)
    return {name for name in ("device", "building", "floor", "stats", "camera") if f"{name}." in blob}


def _public_settings() -> dict[str, Any]:
    return {name: getattr(settings, name) for name in _PUBLIC_SETTINGS_ALLOWLIST if hasattr(settings, name)}


def _camera_context(event: Event) -> dict[str, Any]:
    """The ``camera.*`` section of a camera event (vms.event): ONLY these five
    keys, copied one by one from the event's own payload. Never the camera row
    and never its extra_data (those hold stream addresses and credentials), so
    nothing else can ever be reached through ``camera.``."""
    if event.type != "vms.event":
        return {}
    payload = event.payload or {}
    return {
        "id": payload.get("camera_id"),
        "name": payload.get("camera_name"),
        "status": payload.get("status"),
        "latitude": payload.get("latitude"),
        "longitude": payload.get("longitude"),
    }


async def build_context(
    db: Optional[AsyncSession],
    event: Event,
    needed: Optional[set[str]] = None,
    counter_refs: Optional[set[tuple[str, str, str]]] = None,
) -> dict[str, Any]:
    """Build the evaluation context for ``event``.

    ``db`` may be ``None`` (and ``needed`` empty) for pure unit tests that
    never touch building/device/floor — every DB lookup below is gated on
    both ``db is not None`` and the section being wanted.
    """

    def wants(section: str) -> bool:
        return needed is None or section in needed

    now = datetime.now(timezone.utc)
    context: dict[str, Any] = {
        "event": {
            "id": event.id,
            "type": event.type,
            "source": event.source,
            "timestamp": event.timestamp.isoformat(),
            "depth": event.depth,
        },
        "payload": event.payload,
        "device": {},
        "building": {},
        "floor": {},
        "settings": {"public": _public_settings()},
        "now": {
            "hour": now.hour,
            "weekday": now.weekday(),
            "is_weekend": now.weekday() >= 5,
        },
        # Windowed counters (stats.access_denied_device_5m, ...) — filled
        # below for the (event_type, scope, window) refs the rule uses.
        "stats": {},
        "camera": _camera_context(event),
        # Ids the event itself carries, for actions that need a location even
        # when the rule text never mentions building/floor/device (see
        # engine.location). Underscore-prefixed: not reachable from rule text.
        "_location": {
            "building_id": str(event.building_id) if event.building_id else None,
            "floor_id": str(event.floor_id) if event.floor_id else None,
            "device_id": str(event.device_id) if event.device_id else None,
        },
    }
    if counter_refs:
        context["stats"] = await get_counts(event, counter_refs)

    door: Optional[AccessDoor] = None
    if db is not None and wants("device") and event.device_id:
        door = await _fetch_door(db, event.device_id)
        if door is not None:
            context["device"] = {
                "id": str(door.id),
                "name": door.name,
                "type": "ACCESS_DOOR",
                "online": door.online,
                "ip_address": door.ip_address,
            }
        else:
            asset = await _fetch_asset(db, event.device_id)
            if asset is not None:
                context["device"] = {
                    "id": str(asset.id),
                    "name": asset.name,
                    "type": asset.type,
                    "status": asset.status,
                }

    building_id: Optional[UUID] = event.building_id or (door.building_id if door else None)
    floor_id: Optional[UUID] = event.floor_id or (door.floor_id if door else None)

    if db is not None and wants("building") and building_id:
        context["building"] = await _resolve_building(db, building_id)
    if db is not None and wants("floor") and floor_id:
        context["floor"] = await _resolve_floor(db, floor_id)

    return context


async def _fetch_door(db: AsyncSession, device_id: UUID) -> Optional[AccessDoor]:
    result = await db.execute(select(AccessDoor).where(AccessDoor.id == device_id))
    return result.scalar_one_or_none()


async def _fetch_asset(db: AsyncSession, device_id: UUID) -> Optional[Asset]:
    result = await db.execute(select(Asset).where(Asset.id == device_id))
    return result.scalar_one_or_none()


async def _resolve_building(db: AsyncSession, building_id: UUID) -> dict[str, Any]:
    result = await db.execute(select(AccessBuilding).where(AccessBuilding.id == building_id))
    building = result.scalar_one_or_none()
    if building is None:
        return {}
    return {
        "id": str(building.id),
        "name": building.name,
        "code": building.code,
        "latitude": building.latitude,
        "longitude": building.longitude,
    }


async def _resolve_floor(db: AsyncSession, floor_id: UUID) -> dict[str, Any]:
    result = await db.execute(select(AccessFloor).where(AccessFloor.id == floor_id))
    floor = result.scalar_one_or_none()
    if floor is None:
        return {}
    return {
        "id": str(floor.id),
        "name": floor.label,
        "building_id": str(floor.building_id) if floor.building_id else None,
    }
