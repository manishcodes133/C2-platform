"""Assembles the single payload that renders the whole operator page."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models import STATUS_ALARM, STATUS_LOCKED
from ..schemas import AccessKpis, AccessOverview, AcsConnectionStatus
from .building_service import BuildingService
from .door_service import DoorService
from .event_service import EventService
from .serializers import doors_to_read
from .sync_service import state as sync_state
from .zone_service import ZoneService


class DashboardService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.doors = DoorService(session)
        self.zones = ZoneService(session)
        self.buildings = BuildingService(session)
        self.events = EventService(session)

    async def overview(self) -> AccessOverview:
        """One document: doors, zones, buildings, positions, KPIs, events.

        Doors are read once and reused for every rollup, so the KPI counters,
        the zone chips and the map colours are always describing exactly the
        door list the client receives.
        """
        await self.doors.sync_orphaned_devices()
        doors = await self.doors.list_doors()


        door_reads = doors_to_read(doors)
        zone_reads = await self.zones.list_zone_reads(doors)
        building_reads = await self.buildings.list_building_reads(doors)
        positions = BuildingService.floor_door_positions(doors)
        recent = await self.events.recent_events()
        granted, denied = await self.events.today_counts()

        total = len(doors)
        online = sum(1 for door in doors if door.online)
        locked = sum(
            1 for door in doors if door.online and door.lock_state == STATUS_LOCKED
        )
        alarms = sum(1 for door in doors if door.status == STATUS_ALARM)

        kpis = AccessKpis(
            total_doors=total,
            online_doors=online,
            locked_doors=locked,
            alarm_doors=alarms,
            access_granted_today=granted,
            access_denied_today=denied,
            online_pct=round(online / total * 100) if total else 0,
        )

        acs = AcsConnectionStatus(
            connected=sync_state.connected,
            facechk_configured=settings.facechk_configured,
            last_sync_at=(
                sync_state.last_success_at.isoformat()
                if sync_state.last_success_at
                else None
            ),
            last_sync_error=sync_state.last_error,
            events_ingested_last_run=sync_state.events_ingested_last_run,
            sync_enabled=settings.sync_enabled,
        )

        return AccessOverview(
            kpis=kpis,
            doors=door_reads,
            zones=zone_reads,
            buildings=building_reads,
            recent_events=recent,
            floor_door_positions=positions,
            acs=acs,
            generated_at=datetime.now(timezone.utc).isoformat(),
        )
