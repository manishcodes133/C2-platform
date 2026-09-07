"""Building / floor queries and rollups."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..models import AccessBuilding, AccessFloor, AccessDoor, AccessZone
from ..schemas import BuildingCreate, BuildingRead, BuildingUpdate, DoorPosition
from .serializers import building_to_read


class BuildingService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_buildings(self) -> list[AccessBuilding]:
        result = await self.session.execute(
            select(AccessBuilding)
            .options(selectinload(AccessBuilding.floors))
            .order_by(AccessBuilding.position, AccessBuilding.code)
        )
        return list(result.scalars().unique().all())

    async def get_by_code(self, code: str) -> Optional[AccessBuilding]:
        result = await self.session.execute(
            select(AccessBuilding)
            .options(selectinload(AccessBuilding.floors))
            .where(AccessBuilding.code == code)
        )
        return result.scalars().unique().one_or_none()

    async def list_building_reads(self, doors: list[AccessDoor]) -> list[BuildingRead]:
        """Build every GISBuilding payload from an already-loaded door list."""
        buildings = await self.list_buildings()

        doors_by_building: dict[str, list[AccessDoor]] = {}
        doors_by_floor: dict[str, list[AccessDoor]] = {}
        for door in doors:
            if door.building is not None:
                doors_by_building.setdefault(door.building.code, []).append(door)
            if door.floor is not None:
                doors_by_floor.setdefault(str(door.floor.id), []).append(door)

        return [
            building_to_read(
                building,
                doors_by_floor,
                doors_by_building.get(building.code, []),
            )
            for building in buildings
        ]

    @staticmethod
    def floor_door_positions(doors: list[AccessDoor]) -> dict[str, DoorPosition]:
        """The page's ``FLOOR_DOOR_POSITIONS`` map, served from the DB."""
        return {
            door.code: DoorPosition(x=float(door.floor_x), y=float(door.floor_y))
            for door in doors
            if door.floor_x is not None and door.floor_y is not None
        }

    # ── Write operations ─────────────────────────────────────────────────────

    @staticmethod
    def _slugify(text: str) -> str:
        """Turn a name into a safe code, e.g. 'Block A' -> 'block-a'."""
        text = re.sub(r"[^\w\s-]", "", text.lower())
        return re.sub(r"[\s_-]+", "-", text).strip("-")

    async def get_by_id_or_code(self, identifier: str) -> Optional[AccessBuilding]:
        query = (
            select(AccessBuilding)
            .options(
                selectinload(AccessBuilding.floors).selectinload(AccessFloor.doors),
                selectinload(AccessBuilding.doors),
            )
        )
        try:
            u = uuid.UUID(str(identifier))
            query = query.where(or_(AccessBuilding.id == u, AccessBuilding.code == str(identifier)))
        except ValueError:
            query = query.where(AccessBuilding.code == str(identifier))
        result = await self.session.execute(query)
        return result.scalars().unique().one_or_none()

    async def _sync_floor_devices(
        self, floor_id: uuid.UUID, building_id: uuid.UUID, devices: list[Any]
    ) -> None:
        device_refs: list[str] = []
        ref_names: dict[str, str] = {}
        for d in devices:
            if isinstance(d, dict):
                ref = d.get("deviceId") or d.get("device_id") or d.get("id") or d.get("code") or d.get("name")
                name = d.get("name") or d.get("device_name") or (str(ref) if ref else "")
                if ref:
                    s_ref = str(ref).strip()
                    device_refs.append(s_ref)
                    if name:
                        ref_names[s_ref] = str(name).strip()
            elif isinstance(d, (str, int)):
                s_ref = str(d).strip()
                if s_ref:
                    device_refs.append(s_ref)
                    ref_names[s_ref] = s_ref

        # Unassign any doors previously on this floor that are no longer assigned to this floor
        current_doors_res = await self.session.execute(
            select(AccessDoor).where(AccessDoor.floor_id == floor_id)
        )
        current_doors = list(current_doors_res.scalars().all())
        for cd in current_doors:
            cd_id = str(cd.id)
            cd_code = cd.code or ""
            cd_name = cd.name or ""
            cd_facechk = cd.facechk_device_name or ""
            if not any(
                r in (cd_id, cd_code, cd_name, cd_facechk) for r in device_refs
            ):
                cd.floor_id = None

        if not device_refs:
            return

        for ref in device_refs:
            name_to_use = ref_names.get(ref) or ref
            matched_door = None
            try:
                u = uuid.UUID(ref)
                res = await self.session.execute(
                    select(AccessDoor).where(AccessDoor.id == u)
                )
                matched_door = res.scalars().first()
            except ValueError:
                pass

            if matched_door is None:
                res = await self.session.execute(
                    select(AccessDoor).where(
                        or_(
                            AccessDoor.code == ref,
                            AccessDoor.name == ref,
                            AccessDoor.facechk_device_name == ref,
                            AccessDoor.name == name_to_use,
                            AccessDoor.facechk_device_name == name_to_use,
                        )
                    )
                )
                matched_door = res.scalars().first()

            # Ensure door is associated with a zone
            zone_res = await self.session.execute(select(AccessZone).order_by(AccessZone.position, AccessZone.code))
            first_zone = zone_res.scalars().first()
            default_zone_id = first_zone.id if first_zone else None

            if matched_door is not None:
                matched_door.floor_id = floor_id
                matched_door.building_id = building_id
                matched_door.is_active = True
                matched_door.online = True
                matched_door.sync_status = "synced"
                matched_door.lock_state = "LOCKED"
                matched_door.facechk_device_name = name_to_use
                if matched_door.zone_id is None and default_zone_id:
                    matched_door.zone_id = default_zone_id
                if name_to_use:
                    matched_door.name = name_to_use
            else:
                # Door doesn't exist yet in inventory: create it dynamically
                new_door = AccessDoor(
                    name=name_to_use,
                    code=self._slugify(name_to_use) or f"door-{uuid.uuid4().hex[:6]}",
                    facechk_device_name=name_to_use,
                    building_id=building_id,
                    floor_id=floor_id,
                    zone_id=default_zone_id,
                    lock_state="LOCKED",
                    online=True,
                    is_active=True,
                    sync_status="synced",
                    last_auth_method="FACE",
                )
                self.session.add(new_door)
        await self.session.flush()

    async def list_buildings_with_devices(
        self, building_id: Optional[str] = None
    ) -> list[dict]:
        query = (
            select(AccessBuilding)
            .options(
                selectinload(AccessBuilding.floors).selectinload(AccessFloor.doors),
                selectinload(AccessBuilding.doors),
            )
            .order_by(AccessBuilding.position, AccessBuilding.code)
        )
        if building_id:
            try:
                u = uuid.UUID(str(building_id))
                query = query.where(or_(AccessBuilding.id == u, AccessBuilding.code == str(building_id)))
            except ValueError:
                query = query.where(AccessBuilding.code == str(building_id))

        res = await self.session.execute(query)
        buildings = list(res.scalars().unique().all())

        output = []
        for bld in buildings:
            coords = bld.coordinates
            if not coords or not isinstance(coords, list) or len(coords) < 3:
                lat = float(bld.latitude)
                lng = float(bld.longitude)
                dlat = 0.00035
                dlng = 0.00045
                coords = [
                    [round(lat + dlat, 6), round(lng - dlng, 6)],
                    [round(lat + dlat, 6), round(lng + dlng, 6)],
                    [round(lat - dlat, 6), round(lng + dlng, 6)],
                    [round(lat - dlat, 6), round(lng - dlng, 6)],
                ]

            all_doors: list[AccessDoor] = []
            floors_out = []
            for fl in sorted(bld.floors, key=lambda f: f.position):
                fl_doors = fl.doors or []
                all_doors.extend(fl_doors)
                devices_out = []
                for d in fl_doors:
                    is_act = bool(d.is_active and d.online)
                    dev_name = d.facechk_device_name or d.name or d.code
                    devices_out.append({
                        "id": str(d.id),
                        "name": dev_name,
                        "type": "door_access",
                        "status": "active" if is_act else "inactive",
                    })
                floors_out.append({
                    "id": str(fl.id),
                    "floor_name": fl.label,
                    "floor_number": fl.position,
                    "devices": devices_out,
                })

            if not all_doors:
                bld_status = "mixed"
            elif any(not (d.is_active and d.online) for d in all_doors):
                bld_status = "inactive"
            else:
                bld_status = "active"

            output.append({
                "id": str(bld.id),
                "name": bld.name,
                "coordinates": coords,
                "status": bld_status,
                "floors": floors_out,
            })
        return output

    async def create_building(self, payload: BuildingCreate) -> AccessBuilding:
        """Upsert a building (and its floors) by code."""
        code = payload.code or self._slugify(payload.name) or f"bld-{uuid.uuid4().hex[:6]}"
        existing = await self.get_by_id_or_code(code)
        if existing is None and payload.name:
            existing = await self.get_by_id_or_code(payload.name)

        if existing is not None:
            existing.name = payload.name
            existing.latitude = payload.latitude
            existing.longitude = payload.longitude
            if payload.coordinates is not None:
                existing.coordinates = payload.coordinates
            if payload.site_code is not None:
                existing.site_code = payload.site_code
            if payload.facechk_office_name is not None:
                existing.facechk_office_name = payload.facechk_office_name

            by_code = {floor.code: floor for floor in existing.floors}
            by_id = {str(floor.id): floor for floor in existing.floors}
            seen_ids: set[str] = set()
            for idx, floor_data in enumerate(payload.floors):
                fl_id = str(floor_data.id or "")
                fl_code = floor_data.code or f"{existing.code}-f{idx}"
                fl_label = floor_data.label or floor_data.floor_name or f"Floor {idx + 1}"
                fl_pos = floor_data.position if floor_data.position is not None else idx
                floor = by_id.get(fl_id) or by_code.get(fl_code)
                if floor is not None:
                    floor.label = fl_label
                    floor.position = fl_pos
                    seen_ids.add(str(floor.id))
                    seen_ids.add(floor.code)
                    if floor_data.floor_plan_url is not None:
                        floor.floor_plan_url = floor_data.floor_plan_url
                else:
                    floor = AccessFloor(
                        code=fl_code,
                        label=fl_label,
                        building_id=existing.id,
                        position=fl_pos,
                        floor_plan_url=floor_data.floor_plan_url,
                    )
                    self.session.add(floor)
                    await self.session.flush()
                    seen_ids.add(str(floor.id))
                    seen_ids.add(floor.code)

                if floor_data.devices is not None:
                    await self._sync_floor_devices(floor.id, existing.id, floor_data.devices)

            for c, fl in by_code.items():
                if c not in seen_ids and str(fl.id) not in seen_ids:
                    await self.session.delete(fl)

            await self.session.flush()

            # Unassign any doors belonging to this building that are NOT on the current floors
            await self.session.refresh(existing, ["floors"])
            active_door_ids: set[uuid.UUID] = set()
            for fl in existing.floors:
                fl_doors_res = await self.session.execute(
                    select(AccessDoor).where(AccessDoor.floor_id == fl.id)
                )
                for d in fl_doors_res.scalars().all():
                    active_door_ids.add(d.id)

            existing_doors_res = await self.session.execute(
                select(AccessDoor).where(AccessDoor.building_id == existing.id)
            )
            for d in existing_doors_res.scalars().all():
                if d.id not in active_door_ids:
                    d.building_id = None
                    d.floor_id = None
                    d.is_active = False
                    d.sync_status = "unassigned"

            await self.session.flush()
            await self.session.refresh(existing, ["floors"])
            return existing

        building = AccessBuilding(
            code=code,
            name=payload.name,
            site_code=payload.site_code,
            latitude=payload.latitude,
            longitude=payload.longitude,
            coordinates=payload.coordinates,
            facechk_office_name=payload.facechk_office_name,
            position=payload.position,
        )
        self.session.add(building)
        await self.session.flush()

        for idx, floor_data in enumerate(payload.floors):
            fl_code = floor_data.code or f"{building.code}-f{idx}"
            fl_label = floor_data.label or floor_data.floor_name or f"Floor {idx + 1}"
            fl_pos = floor_data.position if floor_data.position is not None else idx
            floor = AccessFloor(
                code=fl_code,
                label=fl_label,
                building_id=building.id,
                position=fl_pos,
                floor_plan_url=floor_data.floor_plan_url,
            )
            self.session.add(floor)
            await self.session.flush()
            if floor_data.devices is not None:
                await self._sync_floor_devices(floor.id, building.id, floor_data.devices)

        await self.session.flush()
        await self.session.refresh(building, ["floors"])
        return building

    async def update_building(
        self, code: str, payload: BuildingUpdate
    ) -> Optional[AccessBuilding]:
        building = await self.get_by_id_or_code(code)
        if building is None:
            return None
        dump = payload.model_dump(exclude_unset=True)
        floors_payload = dump.pop("floors", None)
        for field, value in dump.items():
            setattr(building, field, value)

        if floors_payload is not None:
            by_code = {floor.code: floor for floor in building.floors}
            by_id = {str(floor.id): floor for floor in building.floors}
            seen_ids: set[str] = set()

            for idx, fl_data in enumerate(floors_payload):
                fl_id = str(fl_data.get("id") or "")
                fl_code = fl_data.get("code") or f"{building.code}-f{idx}"
                fl_label = fl_data.get("label") or fl_data.get("floor_name") or fl_data.get("floorName") or f"Floor {idx + 1}"
                fl_pos = int(fl_data.get("position") or fl_data.get("floor_number") or fl_data.get("floorNumber") or idx)

                floor = by_id.get(fl_id) or by_code.get(fl_code)
                if floor is not None:
                    floor.label = fl_label
                    floor.position = fl_pos
                    seen_ids.add(str(floor.id))
                else:
                    floor = AccessFloor(
                        code=fl_code,
                        label=fl_label,
                        building_id=building.id,
                        position=fl_pos,
                    )
                    self.session.add(floor)
                    await self.session.flush()
                    seen_ids.add(str(floor.id))

                fl_devices = fl_data.get("devices") or []
                if fl_devices:
                    await self._sync_floor_devices(floor.id, building.id, fl_devices)

            for fl in list(building.floors):
                if str(fl.id) not in seen_ids:
                    await self.session.execute(
                        update(AccessDoor).where(AccessDoor.floor_id == fl.id).values(floor_id=None)
                    )
                    await self.session.delete(fl)

        await self.session.flush()
        return building

    async def create_floor(
        self, building_id: str, floor_name: str, floor_number: int
    ) -> AccessFloor:
        bld = await self.get_by_id_or_code(building_id)
        if bld is None:
            raise ValueError(f"Building '{building_id}' not found")

        code = f"{bld.code}-f{floor_number}-{uuid.uuid4().hex[:4]}"
        floor = AccessFloor(
            code=code,
            label=floor_name,
            building_id=bld.id,
            position=floor_number,
        )
        self.session.add(floor)
        await self.session.flush()
        return floor

    async def delete_floor(self, floor_id: str) -> bool:
        # Find floor by id or code
        query = select(AccessFloor)
        try:
            u = uuid.UUID(str(floor_id))
            query = query.where(or_(AccessFloor.id == u, AccessFloor.code == str(floor_id)))
        except ValueError:
            query = query.where(AccessFloor.code == str(floor_id))

        res = await self.session.execute(query)
        floor = res.scalars().unique().one_or_none()
        if floor is None:
            return False

        # Unassign any doors pointing to this floor
        await self.session.execute(
            update(AccessDoor).where(AccessDoor.floor_id == floor.id).values(floor_id=None)
        )
        await self.session.delete(floor)
        await self.session.flush()
        return True

    async def delete_building(self, code: str) -> bool:
        building = await self.get_by_id_or_code(code)
        if building is None:
            return False
        # Soft delete associated doors before deleting the building
        from ..models import AccessDoor
        now = datetime.now(timezone.utc)
        await self.session.execute(
            update(AccessDoor)
            .where(AccessDoor.building_id == building.id)
            .values(
                is_active=False,
                sync_status="deleted_from_admin",
                synced_at=now,
                building_id=None,
            )
        )
        await self.session.delete(building)
        await self.session.flush()
        return True

