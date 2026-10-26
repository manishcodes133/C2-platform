"""Building / floor lookup for the actions (create_alert's coordinates).

``engine.context`` only loads building/floor/device when a rule's text mentions
them, so an action that needs a location cannot rely on the context. This
resolves it from the ids the event carries (building_id, floor_id, or the
device — an access door — which knows its building and floor). Buildings and
doors change rarely, so results are cached per process for a few minutes: a
busy door produces one lookup per TTL, not one per event.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Any, Optional
from uuid import UUID

from .context import _fetch_door, _resolve_building, _resolve_floor

_TTL_SECONDS = 300.0
_MAX_ENTRIES = 512

# {(building_id, floor_id, device_id): (expires_monotonic, {"building": {...}, "floor": {...}})}
_cache: "OrderedDict[tuple, tuple[float, dict[str, dict[str, Any]]]]" = OrderedDict()


def reset_cache() -> None:
    """Test helper."""
    _cache.clear()


def _as_uuid(value: Any) -> Optional[UUID]:
    if not value:
        return None
    try:
        return value if isinstance(value, UUID) else UUID(str(value))
    except (ValueError, TypeError):
        return None


async def resolve_event_location(
    db: Any, building_id: Any = None, floor_id: Any = None, device_id: Any = None
) -> dict[str, dict[str, Any]]:
    """``{"building": {...}, "floor": {...}}`` for the ids an event carries; each
    is ``{}`` when unknown. Never raises — a failed lookup just means no location."""
    bid, fid, did = _as_uuid(building_id), _as_uuid(floor_id), _as_uuid(device_id)
    empty: dict[str, dict[str, Any]] = {"building": {}, "floor": {}}
    if db is None or not (bid or fid or did):
        return empty

    key = (bid, fid, did)
    now = time.monotonic()
    hit = _cache.get(key)
    if hit is not None and hit[0] > now:
        _cache.move_to_end(key)
        return {"building": dict(hit[1]["building"]), "floor": dict(hit[1]["floor"])}

    try:
        if did and not (bid and fid):
            door = await _fetch_door(db, did)
            if door is not None:
                bid = bid or door.building_id
                fid = fid or door.floor_id
        result = {
            "building": await _resolve_building(db, bid) if bid else {},
            "floor": await _resolve_floor(db, fid) if fid else {},
        }
    except Exception:
        return empty

    _cache[key] = (now + _TTL_SECONDS, result)
    while len(_cache) > _MAX_ENTRIES:
        _cache.popitem(last=False)
    return {"building": dict(result["building"]), "floor": dict(result["floor"])}
