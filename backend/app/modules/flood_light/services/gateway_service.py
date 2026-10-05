"""
Gateway Service — CRUD and MQTT status updates.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.models.gateway import FloodLightGateway
from app.modules.flood_light.mqtt.parser import ParsedGatewayStatus
from app.modules.flood_light.schemas.gateway import (
    GatewayCreate,
    GatewayListResponse,
    GatewayRead,
    GatewayUpdate,
)

logger = logging.getLogger(__name__)


class GatewayService:
    """Manages FloodLightGateway records."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ── CRUD ──────────────────────────────────────────────────────────────────

    async def create(self, data: GatewayCreate) -> FloodLightGateway:
        """Manually register a new gateway."""
        existing = await self._get_by_site_gw(data.site_id, data.gateway_id)
        if existing:
            raise ValueError(
                f"Gateway already registered: site_id={data.site_id!r} "
                f"gateway_id={data.gateway_id!r}"
            )

        # gw = FloodLightGateway(
        #     site_id=data.site_id,
        #     gateway_id=data.gateway_id,
        #     name=data.name,
        #     reporting_config=data.reporting_config.model_dump(exclude_none=True),
        #     auto_registered=False,
        # )

        gw = FloodLightGateway(
            site_id=data.site_id,
            gateway_id=data.gateway_id,
            name=data.name,
            asset_id=data.asset_id,
            channel_count=data.channel_count,
            reporting_config=data.reporting_config.model_dump(exclude_none=True),
            auto_registered=False,
        )

        self.db.add(gw)
        await self.db.commit()
        await self.db.refresh(gw)
        logger.info(
            "FL gateway registered site=%s gw=%s id=%s",
            data.site_id,
            data.gateway_id,
            gw.id,
        )
        return gw

    async def get(self, identifier: uuid.UUID | str) -> Optional[FloodLightGateway]:
        if isinstance(identifier, uuid.UUID):
            return await self.db.get(FloodLightGateway, identifier)
        try:
            parsed_uuid = uuid.UUID(str(identifier))
            res = await self.db.get(FloodLightGateway, parsed_uuid)
            if res:
                return res
        except (ValueError, AttributeError):
            pass

        raw_id = str(identifier).strip()
        stmt = select(FloodLightGateway).where(
            (FloodLightGateway.gateway_id == raw_id) | (FloodLightGateway.name == raw_id)
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_or_404(self, gateway_db_id: uuid.UUID | str) -> FloodLightGateway:
        gw = await self.get(gateway_db_id)
        if gw is None:
            raise ValueError(f"Gateway not found: {gateway_db_id}")
        return gw

    # async def update(
    #     self, gateway_db_id: uuid.UUID, data: GatewayUpdate
    # ) -> Optional[FloodLightGateway]:
    #     gw = await self.get(gateway_db_id)
    #     if gw is None:
    #         return None
    #     if data.name is not None:
    #         gw.name = data.name
    #     if data.reporting_config is not None:
    #         gw.reporting_config = data.reporting_config.model_dump(exclude_none=True)
    #     await self.db.commit()
    #     await self.db.refresh(gw)
    #     return gw

    async def update(
        self, gateway_db_id: uuid.UUID, data: GatewayUpdate
    ) -> Optional[FloodLightGateway]:
        gw = await self.get(gateway_db_id)
        if gw is None:
            return None
        if data.name is not None:
            gw.name = data.name
        if data.channel_count is not None:
            gw.channel_count = data.channel_count
        if data.site_id is not None or data.gateway_id is not None:
            new_site_id = data.site_id if data.site_id is not None else gw.site_id
            new_gateway_id = data.gateway_id if data.gateway_id is not None else gw.gateway_id
            existing = await self._get_by_site_gw(new_site_id, new_gateway_id)
            if existing is not None and existing.id != gw.id:
                raise ValueError(
                    f"Gateway already registered: site_id={new_site_id!r} "
                    f"gateway_id={new_gateway_id!r}"
                )
            gw.site_id = new_site_id
            gw.gateway_id = new_gateway_id
        if data.reporting_config is not None:
            gw.reporting_config = data.reporting_config.model_dump(exclude_none=True)
        await self.db.commit()
        await self.db.refresh(gw)
        return gw

    async def delete(self, gateway_db_id: uuid.UUID) -> bool:
        gw = await self.get(gateway_db_id)
        if gw is None:
            return False
        await self.db.delete(gw)
        await self.db.commit()
        return True

    async def list_gateways(
        self,
        limit: int = 100,
        offset: int = 0,
        site_id: Optional[str] = None,
    ) -> GatewayListResponse:
        stmt = select(FloodLightGateway)
        count_stmt = select(func.count()).select_from(FloodLightGateway)
        if site_id:
            stmt = stmt.where(FloodLightGateway.site_id == site_id)
            count_stmt = count_stmt.where(FloodLightGateway.site_id == site_id)

        total = (await self.db.execute(count_stmt)).scalar_one()
        rows = (
            await self.db.execute(
                stmt.order_by(FloodLightGateway.created_at.desc())
                .offset(offset)
                .limit(limit)
            )
        ).scalars().all()

        return GatewayListResponse(
            total=total,
            items=[GatewayRead.model_validate(r) for r in rows],
        )

    # ── MQTT-driven upsert ────────────────────────────────────────────────────

    async def _get_by_site_gw(
        self, site_id: str, gateway_id_str: str
    ) -> Optional[FloodLightGateway]:
        result = await self.db.execute(
            select(FloodLightGateway).where(
                FloodLightGateway.site_id == site_id,
                FloodLightGateway.gateway_id == gateway_id_str,
            )
        )
        return result.scalar_one_or_none()

    async def upsert_from_mqtt_status(
        self,
        site_id: str,
        gateway_id_str: str,
        parsed: ParsedGatewayStatus,
    ) -> Optional[FloodLightGateway]:
        """
        Called by the MQTT service when a gateway status message arrives.
        Auto-registers the gateway if it doesn't exist yet.
        """
        gw = await self._get_by_site_gw(site_id, gateway_id_str)

        if gw is None:
            # Auto-register gateway from MQTT
            gw = FloodLightGateway(
                site_id=site_id,
                gateway_id=gateway_id_str,
                name=f"{site_id}/{gateway_id_str}",
                auto_registered=True,
            )
            self.db.add(gw)
            logger.info(
                "FL gateway auto-registered from MQTT site=%s gw=%s",
                site_id,
                gateway_id_str,
            )

        # Update live status fields
        gw.status = parsed.status
        gw.last_seen_at = datetime.now(timezone.utc)
        if parsed.uptime_s is not None:
            gw.uptime_s = parsed.uptime_s
        if parsed.num_lights is not None:
            gw.num_lights = parsed.num_lights
        if parsed.num_groups is not None:
            gw.num_groups = parsed.num_groups

        await self.db.commit()
        await self.db.refresh(gw)

        # Raise alert on gateway offline
        if parsed.status == "offline":
            from app.services.alert_service import create_module_alert
            await create_module_alert(
                db=self.db,
                alert_name=f"Gateway Offline: {gateway_id_str}",
                alert_type="GATEWAY_OFFLINE",
                severity="HIGH",
                description=f"ModEdge gateway {gateway_id_str} (site {site_id}) went offline.",
                other={"site_id": site_id, "gateway_id": gateway_id_str},
                module_id="LIGHT",
            )

        return gw

    async def mark_offline(self, site_id: str, gateway_id_str: str) -> None:
        """Mark a gateway as offline (called on MQTT disconnect)."""
        gw = await self._get_by_site_gw(site_id, gateway_id_str)
        if gw:
            gw.status = "offline"
            await self.db.commit()
