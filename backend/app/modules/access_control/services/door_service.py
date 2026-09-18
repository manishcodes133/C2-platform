"""
Door queries and operator commands.

Door state is authoritative in Postgres (the "local DB state" model): FaceChk
AMS exposes no relay or lock API, so a LOCK/UNLOCK here mutates
``access_doors`` and writes an :class:`AccessCommandLog` row. Every command
also raises an :class:`AccessEvent` with ``source='operator'`` so the action
appears in the same log as a real punch.

**The hardware seam is :meth:`DoorService._dispatch_to_hardware`.** It is the
only place that would talk to a physical controller. Wire a relay board or a
vendor SDK in there and the rest of this module — routes, schemas, WebSocket,
frontend — needs no change.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional, Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal

from ..config import settings
from ..models import (
    AccessBuilding,
    AccessCommandLog,
    AccessDoor,
    AccessEvent,
    AccessFloor,
    AccessZone,
    CMD_GRANT,
    CMD_LOCK,
    CMD_UNLOCK,
    CMD_ZONE_LOCK,
    CMD_ZONE_UNLOCK,
    RESULT_ACCEPTED,
    RESULT_GRANTED,
    RESULT_REJECTED,
    SOURCE_OPERATOR,
    STATUS_LOCKED,
    STATUS_UNLOCKED,
)
from ..schemas import DoorCommandResult, DoorRead
from ..websocket import EVENT_ACCESS_EVENT, EVENT_DOOR_STATE, EVENT_ZONE_STATE, broadcaster
from .serializers import door_to_read, doors_to_read, zone_label

logger = logging.getLogger(__name__)

# Doors held open by a GRANT, keyed by door id, so a second GRANT on the same
# door cancels the first timer instead of racing it.
_relock_tasks: dict[str, asyncio.Task] = {}

_DOOR_LOADERS = (
    selectinload(AccessDoor.zone),
    selectinload(AccessDoor.building),
    selectinload(AccessDoor.floor),
)


class DoorCommandRejected(Exception):
    """Raised when a command cannot be applied (unknown or offline door)."""


class DoorService:
    """All door reads and writes. Instantiate per request with the session."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ── Queries ──────────────────────────────────────────────────────────────
    async def list_doors(self, include_inactive: bool = False) -> list[AccessDoor]:
        stmt = select(AccessDoor).options(*_DOOR_LOADERS).order_by(AccessDoor.code)
        if not include_inactive:
            stmt = stmt.where(
                AccessDoor.is_active.is_(True),
                AccessDoor.building_id.is_not(None),
                AccessDoor.floor_id.is_not(None),
            )
        result = await self.session.execute(stmt)
        return list(result.scalars().unique().all())

    async def get_by_code(self, code: str) -> Optional[AccessDoor]:
        result = await self.session.execute(
            select(AccessDoor).options(*_DOOR_LOADERS).where(AccessDoor.code == code)
        )
        return result.scalars().unique().one_or_none()

    async def get_by_device_name(self, device_name: str) -> Optional[AccessDoor]:
        result = await self.session.execute(
            select(AccessDoor)
            .options(*_DOOR_LOADERS)
            .where(AccessDoor.facechk_device_name == device_name)
        )
        return result.scalars().unique().one_or_none()

    async def list_doors_in_zone(self, zone_code: str) -> list[AccessDoor]:
        result = await self.session.execute(
            select(AccessDoor)
            .options(*_DOOR_LOADERS)
            .join(AccessZone, AccessDoor.zone_id == AccessZone.id)
            .where(AccessZone.code == zone_code)
            .order_by(AccessDoor.code)
        )
        return list(result.scalars().unique().all())

    async def list_doors_for_building(self, building_id) -> list[AccessDoor]:
        result = await self.session.execute(
            select(AccessDoor)
            .options(*_DOOR_LOADERS)
            .where(AccessDoor.building_id == building_id)
            .order_by(AccessDoor.code)
        )
        return list(result.scalars().unique().all())

    # ── Building/device provisioning ─────────────────────────────────────────
    async def _ensure_building_zone(self, building: AccessBuilding) -> AccessZone:
        """One zone per building, created lazily so a fresh building has
        somewhere real for its door to roll up into instead of an
        unassigned/placeholder zone."""
        code = f"{building.code}-zone"
        existing = (
            await self.session.execute(select(AccessZone).where(AccessZone.code == code))
        ).scalars().one_or_none()
        if existing is not None:
            return existing

        zone = AccessZone(
            code=code,
            name=building.name,
            display_name=building.name,
            color="#10b981",
            required_access_level=1,
            position=0,
        )
        self.session.add(zone)
        await self.session.flush()
        return zone

    async def ensure_building_door(
        self, building: AccessBuilding, *, device_name: str
    ) -> AccessDoor:
        """Bind (or create) the door for a building's linked FaceChk device.

        The admin building-config UI lets an operator link one FaceChk device
        per building. This is what makes that link real: without it the
        building has a pin on the map but zero doors, so its floor plan always
        reads "0 Access Devices" even once a real device is attached.

        The UI links exactly one device per building, so re-saving the same
        building with a *different* device name means "rebind this building's
        door to the new device" — not "add a second door". Falling back to
        the building's existing door (rather than only matching by device
        name) is what makes that an update instead of a duplicate.
        """
        floor = min(building.floors, key=lambda f: f.position, default=None)
        zone = await self._ensure_building_zone(building)

        door = await self.get_by_device_name(device_name)
        if door is None:
            existing_doors = await self.list_doors_for_building(building.id)
            door = existing_doors[0] if existing_doors else None

        if door is None:
            door = AccessDoor(
                code=f"{building.code}-door1",
                name=building.name,
                building_id=building.id,
                admin_asset_id=building.id,
                floor_id=floor.id if floor else None,
                zone_id=zone.id,
                floor_x=50.0,
                floor_y=50.0,
                facechk_device_name=device_name,
                last_auth_method="FACE",
                online=True,
                battery_pct=100,
                is_active=True,
                sync_status="synced",
                synced_at=datetime.now(timezone.utc),
            )
            self.session.add(door)
        else:
            door.name = building.name
            door.facechk_device_name = device_name
            door.building_id = building.id
            door.admin_asset_id = building.id
            door.floor_id = floor.id if floor else door.floor_id
            door.zone_id = zone.id
            door.is_active = True
            door.sync_status = "synced"
            door.synced_at = datetime.now(timezone.utc)

        await self.session.flush()
        return door

    async def sync_orphaned_devices(self) -> list[dict[str, Any]]:
        """Identify devices whose admin building/asset was deleted and soft-delete them."""
        active_bld_ids_subquery = select(AccessBuilding.id)
        stmt = (
            select(AccessDoor)
            .where(
                (AccessDoor.building_id.is_(None)) | (~AccessDoor.building_id.in_(active_bld_ids_subquery)),
                AccessDoor.is_active.is_(True),
            )
        )
        orphaned = (await self.session.execute(stmt)).scalars().all()
        deactivated = []
        now = datetime.now(timezone.utc)
        for door in orphaned:
            door.is_active = False
            door.sync_status = "deleted_from_admin"
            door.synced_at = now
            deactivated.append({"device_id": str(door.id), "device_name": door.name})
        if deactivated:
            await self.session.flush()
            logger.info(
                "access_control.devices.orphaned_deactivated count=%d devices=%s",
                len(deactivated),
                [d["device_name"] for d in deactivated],
            )

        # Also clean up any auto-created zones whose buildings are gone and have no active doors
        active_zone_ids = select(AccessDoor.zone_id).where(
            AccessDoor.is_active.is_(True), AccessDoor.zone_id.is_not(None)
        )
        await self.session.execute(
            delete(AccessZone).where(
                AccessZone.code.like("bld-%-zone"),
                ~AccessZone.id.in_(active_zone_ids),
            )
        )
        await self.session.flush()

        return deactivated

    # ── Configuration ────────────────────────────────────────────────────────
    async def update_door(self, code: str, payload) -> Optional[AccessDoor]:
        """Apply a partial configuration update to one door.

        This is how a door gets bound to its FaceChk device: set
        ``facechk_device_name`` to the exact DEVICE NAME shown in the AMS
        portal's Device Management list, and every subsequent punch from that
        terminal resolves to this door.

        Only fields explicitly supplied are touched, so a caller can bind a
        device without disturbing lock state or policy.
        """
        door = await self.get_by_code(code)
        if door is None:
            return None

        data = payload.model_dump(exclude_unset=True)

        # Resolve placement by code, since the API speaks codes not UUIDs.
        for field, model, attr in (
            ("zone_code", AccessZone, "zone_id"),
            ("building_code", AccessBuilding, "building_id"),
            ("floor_code", AccessFloor, "floor_id"),
        ):
            if field in data:
                value = data.pop(field)
                if value is None:
                    setattr(door, attr, None)
                    continue
                found = (
                    await self.session.execute(
                        select(model).where(model.code == value)
                    )
                ).scalars().one_or_none()
                if found is None:
                    raise DoorCommandRejected(f"Unknown {field} '{value}'")
                setattr(door, attr, found.id)

        for field, value in data.items():
            setattr(door, field, value)

        await self.session.commit()
        return await self.get_by_code(code)

    async def discovered_devices(self) -> list[dict]:
        """Every FaceChk ``device_name`` seen in punches, with binding status.

        Lets an operator discover what is actually reporting before deciding
        which door each terminal belongs to, instead of guessing from the
        portal.
        """
        result = await self.session.execute(
            select(
                AccessEvent.device_name,
                func.count(AccessEvent.id).label("event_count"),
                func.max(AccessEvent.occurred_at).label("last_seen"),
            )
            .where(AccessEvent.device_name.is_not(None))
            .group_by(AccessEvent.device_name)
            .order_by(func.count(AccessEvent.id).desc())
        )
        rows = result.all()

        bound = {
            door.facechk_device_name: door
            for door in await self.list_doors()
            if door.facechk_device_name
        }
        return [
            {
                "deviceName": name,
                "eventCount": int(count),
                "lastSeen": last.isoformat() if last else None,
                "boundDoorCode": bound[name].code if name in bound else None,
                "boundDoorName": bound[name].name if name in bound else None,
            }
            for name, count, last in rows
        ]

    # ── Hardware seam ────────────────────────────────────────────────────────
    async def _dispatch_to_hardware(self, door: AccessDoor, command: str) -> bool:
        """Send the command to the physical controller.

        Returns True when the command is considered applied. The current
        deployment has no controller API, so this is a no-op that reports
        success and the DB remains the source of truth.

        To integrate real hardware, replace the body with a call to the
        controller (HTTP relay, OSDP, Modbus, vendor SDK) and return whether
        it acknowledged. Everything upstream already handles a False by
        rejecting the command and logging the reason.
        """
        logger.info(
            "access_control.door.dispatch door=%s command=%s (local-state mode)",
            door.code, command,
        )
        return True

    # ── Command helpers ──────────────────────────────────────────────────────
    def _snapshot(self, door: AccessDoor) -> dict:
        return {
            "lock_state": door.lock_state,
            "door_sensor": door.door_sensor,
            "tamper": door.tamper,
            "online": door.online,
            "status": door.status,
        }

    async def _log_command(
        self,
        *,
        command: str,
        door: Optional[AccessDoor],
        zone: Optional[AccessZone],
        target_label: str,
        result: str,
        actor_id: Optional[str],
        actor_name: Optional[str],
        reason: Optional[str],
        previous_state: dict,
        new_state: dict,
        affected_count: int = 1,
        hold_open_sec: Optional[int] = None,
    ) -> None:
        self.session.add(
            AccessCommandLog(
                command=command,
                door_id=door.id if door else None,
                zone_id=zone.id if zone else None,
                target_label=target_label,
                requested_by_id=actor_id,
                requested_by_name=actor_name,
                result=result,
                reason=reason,
                hold_open_sec=hold_open_sec,
                affected_count=affected_count,
                previous_state=previous_state,
                new_state=new_state,
            )
        )

    async def _raise_operator_event(
        self,
        door: AccessDoor,
        *,
        result: str,
        actor_name: Optional[str],
        actor_id: Optional[str],
    ) -> AccessEvent:
        event = AccessEvent(
            source=SOURCE_OPERATOR,
            external_id=None,
            occurred_at=datetime.now(timezone.utc),
            result=result,
            door_id=door.id,
            door_name=door.name,
            zone_name=zone_label(door.zone),
            device_name=door.facechk_device_name,
            employee_code=actor_id or "OPERATOR",
            employee_name=actor_name or "Operator",
            method="REMOTE",
            raw={"origin": "operator_command"},
        )
        self.session.add(event)
        return event

    # ── Commands ─────────────────────────────────────────────────────────────
    async def set_lock(
        self,
        code: str,
        *,
        lock: bool,
        actor_id: Optional[str] = None,
        actor_name: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> DoorCommandResult:
        """LOCK or UNLOCK one door."""
        door = await self.get_by_code(code)
        if door is None:
            raise DoorCommandRejected(f"Unknown door '{code}'")

        command = CMD_LOCK if lock else CMD_UNLOCK
        before = self._snapshot(door)

        if not door.online:
            await self._log_command(
                command=command, door=door, zone=None, target_label=door.name,
                result=RESULT_REJECTED, actor_id=actor_id, actor_name=actor_name,
                reason="Door is offline", previous_state=before, new_state=before,
            )
            await self.session.commit()
            return DoorCommandResult(
                accepted=False,
                message=f"{door.name} is offline — command not applied",
                affected_count=0,
                doors=[door_to_read(door)],
            )

        applied = await self._dispatch_to_hardware(door, command)
        if not applied:
            await self._log_command(
                command=command, door=door, zone=None, target_label=door.name,
                result=RESULT_REJECTED, actor_id=actor_id, actor_name=actor_name,
                reason="Controller did not acknowledge",
                previous_state=before, new_state=before,
            )
            await self.session.commit()
            return DoorCommandResult(
                accepted=False,
                message=f"{door.name} — controller did not acknowledge",
                affected_count=0,
                doors=[door_to_read(door)],
            )

        # A manual lock also clears a latched forced-open flag; the operator
        # acting on the door is the acknowledgement.
        door.lock_state = STATUS_LOCKED if lock else STATUS_UNLOCKED
        if lock:
            door.door_sensor = "CLOSED"
            door.forced = False

        self._cancel_relock(door)

        await self._log_command(
            command=command, door=door, zone=None, target_label=door.name,
            result=RESULT_ACCEPTED, actor_id=actor_id, actor_name=actor_name,
            reason=reason, previous_state=before, new_state=self._snapshot(door),
        )
        await self.session.commit()
        await self.session.refresh(door)

        payload = door_to_read(door)
        await broadcaster.broadcast(EVENT_DOOR_STATE, payload.model_dump(by_alias=True))
        return DoorCommandResult(
            accepted=True,
            message=f"{door.name} {'LOCKED' if lock else 'UNLOCKED'}",
            affected_count=1,
            doors=[payload],
        )

    async def grant_access(
        self,
        code: str,
        *,
        hold_open_sec: Optional[int] = None,
        actor_id: Optional[str] = None,
        actor_name: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> DoorCommandResult:
        """Momentary unlock that auto-relocks after the hold-open window."""
        door = await self.get_by_code(code)
        if door is None:
            raise DoorCommandRejected(f"Unknown door '{code}'")

        before = self._snapshot(door)

        if not door.online:
            await self._log_command(
                command=CMD_GRANT, door=door, zone=None, target_label=door.name,
                result=RESULT_REJECTED, actor_id=actor_id, actor_name=actor_name,
                reason="Door is offline", previous_state=before, new_state=before,
            )
            await self.session.commit()
            return DoorCommandResult(
                accepted=False,
                message=f"{door.name} is offline — access not granted",
                affected_count=0,
                doors=[door_to_read(door)],
            )

        hold = hold_open_sec or door.hold_open_sec or 10
        hold = max(1, min(int(hold), settings.max_hold_open_seconds))

        if not await self._dispatch_to_hardware(door, CMD_GRANT):
            await self._log_command(
                command=CMD_GRANT, door=door, zone=None, target_label=door.name,
                result=RESULT_REJECTED, actor_id=actor_id, actor_name=actor_name,
                reason="Controller did not acknowledge",
                previous_state=before, new_state=before, hold_open_sec=hold,
            )
            await self.session.commit()
            return DoorCommandResult(
                accepted=False,
                message=f"{door.name} — controller did not acknowledge",
                affected_count=0,
                doors=[door_to_read(door)],
            )

        now = datetime.now(timezone.utc)
        door.lock_state = STATUS_UNLOCKED
        door.door_sensor = "OPEN"
        door.last_access_at = now
        door.last_user_name = actor_name or "Operator"
        door.last_user_id = actor_id
        # Don't overwrite the door's own reader method — that's the physical
        # device's real credential type (FACE/CARD/...); the event we raise
        # below already correctly records "REMOTE" for this specific action.

        event = await self._raise_operator_event(
            door, result=RESULT_GRANTED, actor_name=actor_name, actor_id=actor_id
        )
        await self._log_command(
            command=CMD_GRANT, door=door, zone=None, target_label=door.name,
            result=RESULT_ACCEPTED, actor_id=actor_id, actor_name=actor_name,
            reason=reason, previous_state=before, new_state=self._snapshot(door),
            hold_open_sec=hold,
        )
        await self.session.commit()
        await self.session.refresh(door)
        await self.session.refresh(event)

        payload = door_to_read(door)
        await broadcaster.broadcast(EVENT_DOOR_STATE, payload.model_dump(by_alias=True))
        from .serializers import event_to_read           # local: avoid cycle at import
        await broadcaster.broadcast(
            EVENT_ACCESS_EVENT, event_to_read(event).model_dump(by_alias=True)
        )

        try:
            from .alert_bridge import push_access_event_alert
            await push_access_event_alert(self.session, event)
        except Exception:                                   # noqa: BLE001
            logger.exception(
                "access_control.door.alert_push_failed door=%s", door.code
            )

        self._schedule_relock(str(door.id), door.code, hold)

        return DoorCommandResult(
            accepted=True,
            message=f"Temporary access granted — {door.name} ({hold}s)",
            affected_count=1,
            doors=[payload],
        )

    async def set_zone_lock(
        self,
        zone_code: str,
        *,
        lock: bool,
        actor_id: Optional[str] = None,
        actor_name: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> DoorCommandResult:
        """Lock or unlock every online door in a zone."""
        zone_result = await self.session.execute(
            select(AccessZone).where(AccessZone.code == zone_code)
        )
        zone = zone_result.scalars().one_or_none()
        if zone is None:
            raise DoorCommandRejected(f"Unknown zone '{zone_code}'")

        doors = await self.list_doors_in_zone(zone_code)
        actionable = [door for door in doors if door.online]
        skipped = len(doors) - len(actionable)

        before = {door.code: self._snapshot(door) for door in doors}

        applied: list[AccessDoor] = []
        for door in actionable:
            if not await self._dispatch_to_hardware(
                door, CMD_ZONE_LOCK if lock else CMD_ZONE_UNLOCK
            ):
                continue
            door.lock_state = STATUS_LOCKED if lock else STATUS_UNLOCKED
            if lock:
                door.door_sensor = "CLOSED"
                door.forced = False
            self._cancel_relock(door)
            applied.append(door)

        await self._log_command(
            command=CMD_ZONE_LOCK if lock else CMD_ZONE_UNLOCK,
            door=None, zone=zone, target_label=zone.name,
            result=RESULT_ACCEPTED if applied else RESULT_REJECTED,
            actor_id=actor_id, actor_name=actor_name,
            reason=reason or (f"{skipped} door(s) offline" if skipped else None),
            previous_state=before,
            new_state={door.code: self._snapshot(door) for door in applied},
            affected_count=len(applied),
        )
        await self.session.commit()

        refreshed = await self.list_doors_in_zone(zone_code)
        payloads = doors_to_read(refreshed)
        await broadcaster.broadcast(
            EVENT_ZONE_STATE,
            {
                "zoneId": zone.code,
                "zoneName": zone.name,
                "lock": lock,
                "affectedCount": len(applied),
                "doors": [item.model_dump(by_alias=True) for item in payloads],
            },
        )

        suffix = f" ({skipped} offline, skipped)" if skipped else ""
        return DoorCommandResult(
            accepted=bool(applied),
            message=(
                f'"{zone.name}" — {len(applied)} door(s) '
                f'{"LOCKED" if lock else "UNLOCKED"}{suffix}'
            ),
            affected_count=len(applied),
            doors=payloads,
        )

    # ── Auto-relock timers ───────────────────────────────────────────────────
    def _cancel_relock(self, door: AccessDoor) -> None:
        task = _relock_tasks.pop(str(door.id), None)
        if task and not task.done():
            task.cancel()

    def _schedule_relock(self, door_id: str, door_code: str, delay: int) -> None:
        existing = _relock_tasks.pop(door_id, None)
        if existing and not existing.done():
            existing.cancel()
        _relock_tasks[door_id] = asyncio.create_task(
            _relock_after(door_id, door_code, delay)
        )


async def _relock_after(door_id: str, door_code: str, delay: int) -> None:
    """Relock a granted door once its hold-open window expires.

    Runs on its own session because the request that issued the GRANT has long
    since returned and closed its own.
    """
    try:
        await asyncio.sleep(delay)
    except asyncio.CancelledError:
        return

    try:
        async with AsyncSessionLocal() as session:
            service = DoorService(session)
            door = await service.get_by_code(door_code)
            if door is None or door.lock_state == STATUS_LOCKED:
                return
            door.lock_state = STATUS_LOCKED
            door.door_sensor = "CLOSED"
            await session.commit()
            await session.refresh(door)
            await broadcaster.broadcast(
                EVENT_DOOR_STATE, door_to_read(door).model_dump(by_alias=True)
            )
            logger.info("access_control.door.auto_relock door=%s", door_code)
    except Exception:                                   # noqa: BLE001
        logger.exception("access_control.door.auto_relock_failed door=%s", door_code)
    finally:
        _relock_tasks.pop(door_id, None)
