"""
Fence Integration Service.

Handles the fence intrusion → flood light activation workflow.
Called when a fence alarm event is received.

Workflow:
  1. Look up FenceZoneLightGroupMapping by asset_id or zone_label
  2. For each mapped group, resolve the parent gateway
  3. Publish GROUP ON command via MQTT
  4. Create FloodLightCommand record
"""

from __future__ import annotations

import logging
import uuid
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.services.command_service import (
    CommandService,
    CMD_GROUP_OPERATE,
)
from app.modules.flood_light.services.group_service import GroupService

logger = logging.getLogger(__name__)


class FenceIntegrationService:
    """
    Integrates fence intrusion events with flood light activation.

    Usage (called from the electric fence poller or alert handler):

        service = FenceIntegrationService(db)
        await service.on_fence_intrusion(
            fence_asset_id=asset_uuid,  # or
            fence_zone_label="ZONE-NORTH-01",
        )
    """

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def on_fence_intrusion(
        self,
        fence_asset_id: Optional[uuid.UUID] = None,
        fence_zone_label: Optional[str] = None,
    ) -> None:
        """
        Trigger flood light ON for all groups mapped to this fence zone.
        """
        from app.modules.flood_light.mqtt.service import FloodLightMQTTService

        group_svc = GroupService(self.db)
        cmd_svc = CommandService(self.db)

        # Resolve mapped groups
        if fence_asset_id:
            groups = await group_svc.get_groups_for_fence_asset(fence_asset_id)
        elif fence_zone_label:
            groups = await group_svc.get_groups_for_fence_label(fence_zone_label)
        else:
            logger.warning(
                "FenceIntegration: on_fence_intrusion called with no zone identifier"
            )
            return

        if not groups:
            logger.debug(
                "FenceIntegration: no flood light groups mapped for asset=%s label=%s",
                fence_asset_id,
                fence_zone_label,
            )
            return

        # Import at runtime to avoid circular imports
        try:
            from fastapi import Request
            # Get service from app state (requires app context)
            from app.main import app  # type: ignore[import]
            fl_mqtt: Optional[FloodLightMQTTService] = getattr(
                app.state, "fl_mqtt_service", None
            )
        except Exception:
            fl_mqtt = None

        for group in groups:
            # Resolve gateway info for MQTT topic
            from app.modules.flood_light.models.gateway import FloodLightGateway
            gw = await self.db.get(FloodLightGateway, group.gateway_id)
            if gw is None:
                continue

            # Build command payload
            payload = {
                "power": True,
            }

            # Create command record
            cmd = await cmd_svc.create_command(
                gateway_db_id=gw.id,
                target_type="group",
                target_id=group.group_id,
                command_type=CMD_GROUP_OPERATE,
                payload=payload,
            )

            # Include request_id in payload
            payload["request_id"] = cmd.request_id

            # Publish via MQTT
            if fl_mqtt:
                await fl_mqtt.publish_group_command(
                    site_id=gw.site_id,
                    gateway_id=gw.gateway_id,
                    group_id=group.group_id,
                    payload=payload,
                )
                logger.info(
                    "FenceIntegration: activated group=%s on gateway=%s/%s "
                    "request_id=%s",
                    group.group_id,
                    gw.site_id,
                    gw.gateway_id,
                    cmd.request_id,
                )
            else:
                logger.warning(
                    "FenceIntegration: fl_mqtt_service not available — "
                    "MQTT command not sent for group=%s",
                    group.group_id,
                )

    async def on_fence_clear(
        self,
        fence_asset_id: Optional[uuid.UUID] = None,
        fence_zone_label: Optional[str] = None,
    ) -> None:
        """
        Turn off flood lights if auto_off_on_clear is configured.
        """
        from app.modules.flood_light.mqtt.service import FloodLightMQTTService
        from sqlalchemy import select
        from app.modules.flood_light.models.fence_mapping import FenceZoneLightGroupMapping

        # Find mappings with auto_off_on_clear=True
        stmt = select(FenceZoneLightGroupMapping).where(
            FenceZoneLightGroupMapping.enabled == True,  # noqa: E712
            FenceZoneLightGroupMapping.auto_off_on_clear == True,  # noqa: E712
        )
        if fence_asset_id:
            stmt = stmt.where(FenceZoneLightGroupMapping.fence_asset_id == fence_asset_id)
        elif fence_zone_label:
            stmt = stmt.where(FenceZoneLightGroupMapping.fence_zone_label == fence_zone_label)

        result = await self.db.execute(stmt)
        mappings = result.scalars().all()

        if not mappings:
            return

        try:
            from app.main import app  # type: ignore[import]
            fl_mqtt: Optional[FloodLightMQTTService] = getattr(
                app.state, "fl_mqtt_service", None
            )
        except Exception:
            fl_mqtt = None

        cmd_svc = CommandService(self.db)

        for mapping in mappings:
            from app.modules.flood_light.models.group import FloodLightGroup
            from app.modules.flood_light.models.gateway import FloodLightGateway

            group = await self.db.get(FloodLightGroup, mapping.light_group_id)
            if group is None:
                continue
            gw = await self.db.get(FloodLightGateway, group.gateway_id)
            if gw is None:
                continue

            payload = {"power": False}
            cmd = await cmd_svc.create_command(
                gateway_db_id=gw.id,
                target_type="group",
                target_id=group.group_id,
                command_type=CMD_GROUP_OPERATE,
                payload=payload,
            )
            payload["request_id"] = cmd.request_id

            if fl_mqtt:
                await fl_mqtt.publish_group_command(
                    site_id=gw.site_id,
                    gateway_id=gw.gateway_id,
                    group_id=group.group_id,
                    payload=payload,
                )
                logger.info(
                    "FenceIntegration: auto-off group=%s on fence clear",
                    group.group_id,
                )
