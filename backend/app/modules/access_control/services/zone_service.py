"""Zone queries and rollups."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import AccessDoor, AccessZone
from ..schemas import ZoneRead
from .serializers import zone_to_read


class ZoneService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_zones(self) -> list[AccessZone]:
        result = await self.session.execute(
            select(AccessZone).order_by(AccessZone.position, AccessZone.code)
        )
        return list(result.scalars().all())

    async def get_by_code(self, code: str) -> Optional[AccessZone]:
        result = await self.session.execute(
            select(AccessZone).where(AccessZone.code == code)
        )
        return result.scalars().one_or_none()

    async def list_zone_reads(self, doors: list[AccessDoor]) -> list[ZoneRead]:
        """Build every ZoneRead from an already-loaded door list.
        
        Ensures the operator Zone Overview panel displays configured zones and their
        active doors. If a door has no explicit zone assigned, it groups under the primary
        active zone so operator visibility and zone locks remain functional.
        """
        zones = await self.list_zones()
        if not zones:
            return []

        by_zone: dict[str, list[AccessDoor]] = {zone.code: [] for zone in zones}
        for door in doors:
            if door.zone is not None and door.zone.code in by_zone:
                by_zone[door.zone.code].append(door)
            elif zones:
                # Assign to primary zone (e.g. z-1 Main Entrance) so it appears in overview
                by_zone[zones[0].code].append(door)

        # Priority: zones with active doors, then remaining system zones
        zones_with_doors = [z for z in zones if len(by_zone.get(z.code, [])) > 0]
        empty_zones = [z for z in zones if len(by_zone.get(z.code, [])) == 0]

        # Display zones with doors plus primary zones (up to all configured zones)
        selected_zones = zones_with_doors + empty_zones[: max(0, 4 - len(zones_with_doors))]
        if not selected_zones:
            selected_zones = zones

        return [zone_to_read(zone, by_zone.get(zone.code, [])) for zone in selected_zones]

