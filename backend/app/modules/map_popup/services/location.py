"""Resolve where an alert is, for the map pin and the nearest-camera search.

Order: the alert's own lat/lon, then its asset, then its flood-light gateway,
then its site/building. If none yields a point the alert is "location
unknown" (no pin). Building/floor ids come from ``other`` or, for access
control alerts, from the door the alert is about — they feed the same-floor /
same-building camera tiers even when the alert has a lat/lon of its own.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from typing import Any, Optional, Protocol

from geoalchemy2 import Geometry
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Asset, VMSCamera

from .nearest import Origin

logger = logging.getLogger(__name__)

Point = tuple[float, float]  # (lat, lon)


@dataclass(frozen=True)
class ResolvedLocation:
    lat: Optional[float] = None
    lon: Optional[float] = None
    building_id: Optional[str] = None
    floor_id: Optional[str] = None
    source: Optional[str] = None  # alert | asset | gateway | building | None

    @property
    def known(self) -> bool:
        return self.lat is not None and self.lon is not None

    @property
    def origin(self) -> Origin:
        return Origin(self.lat, self.lon, self.building_id, self.floor_id)

    def to_dict(self) -> dict[str, Any]:
        return {
            "lat": self.lat,
            "lon": self.lon,
            "building_id": self.building_id,
            "floor_id": self.floor_id,
            "source": self.source,
        }


class LocationLookups(Protocol):
    async def asset_point(self, asset_id: str) -> Optional[Point]: ...
    async def gateway_point(self, site_id: Optional[str], gateway_id: str) -> Optional[Point]: ...
    async def door_context(self, door_id: str) -> Optional[dict[str, Any]]: ...
    async def building_point(self, *, building_id: Optional[str], site_code: Optional[str]) -> Optional[Point]: ...


def _as_uuid(value: Any) -> Optional[uuid.UUID]:
    try:
        return uuid.UUID(str(value)) if value else None
    except (ValueError, TypeError):
        return None


def _valid_point(lat: Any, lon: Any) -> Optional[Point]:
    try:
        if lat is None or lon is None:
            return None
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    return (lat, lon) if -90 <= lat <= 90 and -180 <= lon <= 180 else None


class DbLookups:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def asset_point(self, asset_id: str) -> Optional[Point]:
        aid = _as_uuid(asset_id)
        if not aid:
            return None
        row = (
            await self.db.execute(
                select(
                    func.ST_Y(Asset.location.cast(Geometry)).label("lat"),
                    func.ST_X(Asset.location.cast(Geometry)).label("lon"),
                ).where(Asset.id == aid)
            )
        ).first()
        if row and (pt := _valid_point(row.lat, row.lon)):
            return pt
        # A camera asset may carry its position on the VMS camera row instead.
        cam = (await self.db.execute(select(VMSCamera.lat, VMSCamera.lon).where(VMSCamera.asset_id == aid))).first()
        return _valid_point(cam.lat, cam.lon) if cam else None

    async def gateway_point(self, site_id: Optional[str], gateway_id: str) -> Optional[Point]:
        from app.modules.flood_light.models import FloodLightGateway

        query = select(FloodLightGateway.asset_id).where(FloodLightGateway.gateway_id == str(gateway_id))
        if site_id:
            query = query.where(FloodLightGateway.site_id == str(site_id))
        asset_id = (await self.db.execute(query)).scalars().first()
        return await self.asset_point(str(asset_id)) if asset_id else None

    async def door_context(self, door_id: str) -> Optional[dict[str, Any]]:
        from app.modules.access_control.models import AccessBuilding, AccessDoor

        did = _as_uuid(door_id)
        if not did:
            return None
        row = (
            await self.db.execute(
                select(AccessDoor.building_id, AccessDoor.floor_id, AccessBuilding.latitude, AccessBuilding.longitude)
                .outerjoin(AccessBuilding, AccessBuilding.id == AccessDoor.building_id)
                .where(AccessDoor.id == did)
            )
        ).first()
        if not row:
            return None
        return {
            "building_id": str(row.building_id) if row.building_id else None,
            "floor_id": str(row.floor_id) if row.floor_id else None,
            "point": _valid_point(row.latitude, row.longitude),
        }

    async def building_point(self, *, building_id: Optional[str], site_code: Optional[str]) -> Optional[Point]:
        from app.modules.access_control.models import AccessBuilding

        query = select(AccessBuilding.latitude, AccessBuilding.longitude)
        bid = _as_uuid(building_id)
        if bid:
            query = query.where(AccessBuilding.id == bid)
        elif site_code:
            query = query.where(AccessBuilding.site_code == str(site_code))
        else:
            return None
        row = (await self.db.execute(query)).first()
        return _valid_point(row.latitude, row.longitude) if row else None


async def resolve_location(
    lookups: LocationLookups,
    *,
    lat: Any = None,
    lon: Any = None,
    asset_id: Any = None,
    other: Optional[dict[str, Any]] = None,
) -> ResolvedLocation:
    other = other if isinstance(other, dict) else {}
    building_id = str(other["building_id"]) if other.get("building_id") else None
    floor_id = str(other["floor_id"]) if other.get("floor_id") else None
    door_point: Optional[Point] = None

    if other.get("door_id") and not (building_id and floor_id):
        door = await lookups.door_context(str(other["door_id"]))
        if door:
            building_id = building_id or door["building_id"]
            floor_id = floor_id or door["floor_id"]
            door_point = door["point"]

    def done(pt: Point, source: str) -> ResolvedLocation:
        return ResolvedLocation(pt[0], pt[1], building_id, floor_id, source)

    if pt := _valid_point(lat, lon):
        return done(pt, "alert")
    if asset_id and (pt := await lookups.asset_point(str(asset_id))):
        return done(pt, "asset")
    if other.get("gateway_id") and (
        pt := await lookups.gateway_point(other.get("site_id"), str(other["gateway_id"]))
    ):
        return done(pt, "gateway")
    if door_point:
        return done(door_point, "building")
    if (building_id or other.get("site_id")) and (
        pt := await lookups.building_point(building_id=building_id, site_code=other.get("site_id"))
    ):
        return done(pt, "building")

    return ResolvedLocation(None, None, building_id, floor_id, None)
