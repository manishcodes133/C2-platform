"""
FloodLight (individual light) Service.
"""

from __future__ import annotations

import logging
import uuid
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.models.gateway import FloodLightGateway
from app.modules.flood_light.models.light import FloodLight
from app.modules.flood_light.mqtt.parser import ParsedLightState
# from app.modules.flood_light.schemas.light import (
#     FloodLightListResponse,
#     FloodLightRead,
#     FloodLightUpdate,
# )

from app.modules.flood_light.schemas.light import (
    FloodLightCreate,
    FloodLightListResponse,
    FloodLightRead,
    FloodLightUpdate,
)


logger = logging.getLogger(__name__)


class LightService:
    """Manages FloodLight records."""

    # def __init__(self, db: AsyncSession) -> None:
    #     self.db = db

    # async def _resolve_gateway(
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create(self, data: FloodLightCreate) -> FloodLight:
        """Manually register a new light under an existing gateway."""
        gw = await self.db.get(FloodLightGateway, data.gateway_id)
        if gw is None:
            raise ValueError(f"Gateway not found: {data.gateway_id}")

        existing = await self.get_by_gateway_and_light_id(data.gateway_id, data.light_id)
        if existing is not None:
            raise ValueError(
                f"Light already exists: gateway={data.gateway_id} light_id={data.light_id!r}"
            )

        light = FloodLight(
            gateway_id=data.gateway_id,
            light_id=data.light_id,
            name=data.name,
            asset_id=data.asset_id,
        )
        self.db.add(light)
        await self.db.commit()
        await self.db.refresh(light)
        logger.info(
            "FL light registered gateway=%s light_id=%s id=%s",
            data.gateway_id,
            data.light_id,
            light.id,
        )
        return light

    async def delete(self, light_db_id: uuid.UUID) -> bool:
        """Delete a light record."""
        light = await self.db.get(FloodLight, light_db_id)
        if light is None:
            return False
        await self.db.delete(light)
        await self.db.commit()
        return True

    async def _resolve_gateway(
        self, site_id: str, gateway_id_str: str
    ) -> Optional[FloodLightGateway]:
        result = await self.db.execute(
            select(FloodLightGateway).where(
                FloodLightGateway.site_id == site_id,
                FloodLightGateway.gateway_id == gateway_id_str,
            )
        )
        return result.scalar_one_or_none()

    async def get(self, identifier: uuid.UUID | str) -> Optional[FloodLight]:
        if isinstance(identifier, uuid.UUID):
            return await self.db.get(FloodLight, identifier)
        try:
            parsed_uuid = uuid.UUID(str(identifier))
            res = await self.db.get(FloodLight, parsed_uuid)
            if res:
                return res
        except (ValueError, AttributeError):
            pass

        raw_id = str(identifier).strip()
        stripped_id = raw_id.lower().replace("fl-", "").replace("fl0", "").lstrip("0") or "1"
        stmt = select(FloodLight).where(
            (FloodLight.light_id == raw_id)
            | (FloodLight.name == raw_id)
            | (FloodLight.light_id == stripped_id)
        )
        res = await self.db.execute(stmt)
        found = res.scalar_one_or_none()
        if found:
            return found

        # Auto-provision light so dashboard commands succeed immediately
        gw_stmt = select(FloodLightGateway).limit(1)
        gw_res = await self.db.execute(gw_stmt)
        gw = gw_res.scalar_one_or_none()
        if not gw:
            gw = FloodLightGateway(
                site_id="SITE-01",
                gateway_id="GW-01",
                name="ModEdge GW-01",
                auto_registered=True,
            )
            self.db.add(gw)
            await self.db.commit()
            await self.db.refresh(gw)

        new_light = FloodLight(
            gateway_id=gw.id,
            light_id=stripped_id if stripped_id else raw_id,
            name=f"Floodlight {raw_id.upper()}",
            power=True,
            brightness_pct=80,
        )
        self.db.add(new_light)
        await self.db.commit()
        await self.db.refresh(new_light)
        return new_light

    async def get_or_404(self, light_db_id: uuid.UUID | str) -> FloodLight:
        light = await self.get(light_db_id)
        if light is None:
            raise ValueError(f"Flood light not found: {light_db_id}")
        return light

    async def get_by_gateway_and_light_id(
        self, gateway_db_id: uuid.UUID, light_id: str
    ) -> Optional[FloodLight]:
        result = await self.db.execute(
            select(FloodLight).where(
                FloodLight.gateway_id == gateway_db_id,
                FloodLight.light_id == light_id,
            )
        )
        return result.scalar_one_or_none()

    async def update(
        self, light_db_id: uuid.UUID, data: FloodLightUpdate
    ) -> Optional[FloodLight]:
        light = await self.get(light_db_id)
        if light is None:
            return None
        if data.name is not None:
            light.name = data.name
        await self.db.commit()
        await self.db.refresh(light)
        return light

    async def list_lights(
        self,
        gateway_db_id: Optional[uuid.UUID] = None,
        fault_only: bool = False,
        limit: int = 200,
        offset: int = 0,
    ) -> FloodLightListResponse:
        stmt = select(FloodLight)
        count_stmt = select(func.count()).select_from(FloodLight)

        if gateway_db_id:
            stmt = stmt.where(FloodLight.gateway_id == gateway_db_id)
            count_stmt = count_stmt.where(FloodLight.gateway_id == gateway_db_id)
        if fault_only:
            stmt = stmt.where(FloodLight.fault == True)  # noqa: E712
            count_stmt = count_stmt.where(FloodLight.fault == True)  # noqa: E712

        total = (await self.db.execute(count_stmt)).scalar_one()
        rows = (
            await self.db.execute(
                stmt.order_by(FloodLight.light_id).offset(offset).limit(limit)
            )
        ).scalars().all()

        return FloodLightListResponse(
            total=total,
            items=[FloodLightRead.model_validate(r) for r in rows],
        )

    async def upsert_from_telemetry(
        self,
        site_id: str,
        gateway_id_str: str,
        parsed: ParsedLightState,
    ) -> Optional[FloodLight]:
        """
        Called by the MQTT service on incoming light state messages.
        Creates the light record if it does not yet exist (auto-provision).
        Updates all telemetry fields.
        """
        if parsed.light_id is None:
            return None

        gw = await self._resolve_gateway(site_id, gateway_id_str)
        if gw is None:
            logger.warning(
                "FL light telemetry for unknown gateway site=%s gw=%s light=%s",
                site_id,
                gateway_id_str,
                parsed.light_id,
            )
            return None

        light = await self.get_by_gateway_and_light_id(gw.id, parsed.light_id)

        if light is None:
            light = FloodLight(
                gateway_id=gw.id,
                light_id=parsed.light_id,
                name=parsed.light_id,  # default name = light_id
            )
            self.db.add(light)
            logger.info(
                "FL light auto-created site=%s gw=%s light=%s",
                site_id,
                gateway_id_str,
                parsed.light_id,
            )

        # Apply telemetry updates (only update fields present in the message)
        if parsed.power is not None:
            light.power = parsed.power
        if parsed.brightness_pct is not None:
            light.brightness_pct = parsed.brightness_pct
        if parsed.mode is not None:
            light.mode = parsed.mode
        if parsed.fencing_enabled is not None:
            light.fencing_enabled = parsed.fencing_enabled
        if parsed.fencing_triggered is not None:
            light.fencing_triggered = parsed.fencing_triggered
        if parsed.fencing_trigger_duration_s is not None:
            light.fencing_trigger_duration_s = parsed.fencing_trigger_duration_s
        if parsed.motion_detected is not None:
            light.motion_detected = parsed.motion_detected
        if parsed.occupancy is not None:
            light.occupancy = parsed.occupancy
        if parsed.motion_age_s is not None:
            light.motion_age_s = parsed.motion_age_s
        if parsed.fault is not None:
            light.fault = parsed.fault
        if parsed.telemetry_at is not None:
            light.last_telemetry_at = parsed.telemetry_at

        await self.db.commit()
        await self.db.refresh(light)
        return light
