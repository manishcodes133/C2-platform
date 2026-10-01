"""Nearest-camera ranking.

Priority: same floor, then same building, then nearest by distance within the
radius. Floor/building matches are not radius-limited (an indoor camera on the
alert's floor is relevant whatever its lat/lon says). Disabled or offline
cameras are skipped so the next candidate takes its place.

``rank_cameras`` is pure; ``find_nearest_cameras`` is the DB wrapper.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Iterable, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import VMSCamera

from ..config import settings

# Statuses that mean "do not show this camera in a pop-up".
UNAVAILABLE_STATUSES = {"offline", "error", "inactive", "disabled"}

MATCH_FLOOR = "floor"
MATCH_BUILDING = "building"
MATCH_DISTANCE = "distance"
_TIER = {MATCH_FLOOR: 0, MATCH_BUILDING: 1, MATCH_DISTANCE: 2}


@dataclass(frozen=True)
class Origin:
    lat: Optional[float] = None
    lon: Optional[float] = None
    building_id: Optional[str] = None
    floor_id: Optional[str] = None


@dataclass(frozen=True)
class CameraCandidate:
    id: str
    name: str
    status: str
    lat: Optional[float]
    lon: Optional[float]
    building_id: Optional[str] = None
    floor_id: Optional[str] = None
    is_selected: bool = True


@dataclass(frozen=True)
class RankedCamera:
    camera: CameraCandidate
    match: str
    distance_m: Optional[float]

    def to_dict(self) -> dict[str, Any]:
        cam = self.camera
        return {
            "camera_id": cam.id,
            "name": cam.name,
            "status": cam.status,
            "distance_m": None if self.distance_m is None else round(self.distance_m, 1),
            "match": self.match,
            "lat": cam.lat,
            "lon": cam.lon,
        }


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = p2 - p1
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def is_available(cam: CameraCandidate) -> bool:
    return cam.is_selected and (cam.status or "unknown").lower() not in UNAVAILABLE_STATUSES


def rank_cameras(
    origin: Origin,
    cameras: Iterable[CameraCandidate],
    radius_m: float,
    max_results: int,
) -> list[RankedCamera]:
    ranked: list[RankedCamera] = []
    for cam in cameras:
        if not is_available(cam):
            continue

        distance: Optional[float] = None
        if None not in (origin.lat, origin.lon, cam.lat, cam.lon):
            distance = haversine_m(origin.lat, origin.lon, cam.lat, cam.lon)

        if origin.floor_id and cam.floor_id == origin.floor_id:
            match = MATCH_FLOOR
        elif origin.building_id and cam.building_id == origin.building_id:
            match = MATCH_BUILDING
        elif distance is not None and distance <= radius_m:
            match = MATCH_DISTANCE
        else:
            continue
        ranked.append(RankedCamera(cam, match, distance))

    # Unknown distance (no coordinates) sorts after known within the same tier.
    ranked.sort(key=lambda r: (_TIER[r.match], r.distance_m is None, r.distance_m or 0.0, r.camera.name))
    return ranked[:max_results]


def _extra_id(cam: VMSCamera, key: str) -> Optional[str]:
    # vms_cameras has no building_id/floor_id columns yet (see Phase 7A report);
    # until a migration adds them they live in extra_data. A real column wins.
    value = getattr(cam, key, None)
    if value is None and isinstance(cam.extra_data, dict):
        value = cam.extra_data.get(key)
    return str(value) if value else None


def to_candidate(cam: VMSCamera) -> CameraCandidate:
    return CameraCandidate(
        id=str(cam.id),
        name=cam.name,
        status=cam.status or "unknown",
        lat=cam.lat,
        lon=cam.lon,
        building_id=_extra_id(cam, "building_id"),
        floor_id=_extra_id(cam, "floor_id"),
        is_selected=bool(cam.is_selected),
    )


async def find_nearest_cameras(
    db: AsyncSession,
    origin: Origin,
    *,
    radius_m: Optional[float] = None,
    max_results: Optional[int] = None,
) -> list[RankedCamera]:
    # Only operator-managed cameras (the set Live View lists).
    rows = (await db.execute(select(VMSCamera).where(VMSCamera.is_selected.is_(True)))).scalars().all()
    return rank_cameras(
        origin,
        [to_candidate(c) for c in rows],
        radius_m if radius_m is not None else settings.camera_nearest_radius_m,
        max_results if max_results is not None else settings.camera_popup_max,
    )
