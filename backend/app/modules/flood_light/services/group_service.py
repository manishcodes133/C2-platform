"""
Group / Zone Service.
"""

from __future__ import annotations

import logging
import uuid
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.models.gateway import FloodLightGateway
from app.modules.flood_light.models.group import FloodLightGroup
from app.modules.flood_light.models.fence_mapping import FenceZoneLightGroupMapping
from app.modules.flood_light.mqtt.parser import ParsedGroupState
from app.modules.flood_light.schemas.group import (
    FenceMappingCreate,
    FenceMappingRead,
    GroupCreate,
    GroupListResponse,
    GroupRead,
    GroupUpdate,
)

logger = logging.getLogger(__name__)


class GroupService:
    """Manages FloodLightGroup records and fence-zone mappings."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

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

    # ── Group CRUD ────────────────────────────────────────────────────────────

    async def create(self, data: GroupCreate) -> FloodLightGroup:
        # Verify gateway exists
        gw = await self.db.get(FloodLightGateway, data.gateway_id)
        if gw is None:
            raise ValueError(f"Gateway not found: {data.gateway_id}")

        # Check uniqueness
        existing = await self._get_by_gateway_and_group_id(data.gateway_id, data.group_id)
        if existing:
            raise ValueError(
                f"Group already exists: gateway={data.gateway_id} group_id={data.group_id!r}"
            )

        group = FloodLightGroup(
            gateway_id=data.gateway_id,
            group_id=data.group_id,
            name=data.name,
            members=data.members,
            provisioning_status="pending",
        )
        self.db.add(group)
        await self.db.commit()
        await self.db.refresh(group)
        logger.info("FL group created id=%s group_id=%s", group.id, group.group_id)
        return group

    async def get(self, identifier: uuid.UUID | str) -> Optional[FloodLightGroup]:
        if isinstance(identifier, uuid.UUID):
            return await self.db.get(FloodLightGroup, identifier)
        try:
            parsed_uuid = uuid.UUID(str(identifier))
            res = await self.db.get(FloodLightGroup, parsed_uuid)
            if res:
                return res
        except (ValueError, AttributeError):
            pass

        raw_id = str(identifier).strip()
        stmt = select(FloodLightGroup).where(
            (FloodLightGroup.group_id == raw_id) | (FloodLightGroup.name == raw_id)
        )
        res = await self.db.execute(stmt)
        found = res.scalar_one_or_none()
        if found:
            return found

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

        new_group = FloodLightGroup(
            gateway_id=gw.id,
            group_id=raw_id,
            name=f"Zone {raw_id}",
            members=["1", "2", "3"],
        )
        self.db.add(new_group)
        await self.db.commit()
        await self.db.refresh(new_group)
        return new_group

    async def get_or_404(self, group_db_id: uuid.UUID | str) -> FloodLightGroup:
        group = await self.get(group_db_id)
        if group is None:
            raise ValueError(f"Group not found: {group_db_id}")
        return group

    async def _get_by_gateway_and_group_id(
        self, gateway_db_id: uuid.UUID, group_id: str
    ) -> Optional[FloodLightGroup]:
        result = await self.db.execute(
            select(FloodLightGroup).where(
                FloodLightGroup.gateway_id == gateway_db_id,
                FloodLightGroup.group_id == group_id,
            )
        )
        return result.scalar_one_or_none()

    async def update(
        self, group_db_id: uuid.UUID, data: GroupUpdate
    ) -> Optional[FloodLightGroup]:
        group = await self.get(group_db_id)
        if group is None:
            return None
        if data.name is not None:
            group.name = data.name
        if data.members is not None:
            group.members = data.members
            # Members changed — mark provisioning as pending (re-provisioning needed)
            group.provisioning_status = "pending"
            group.members_done = None
            group.members_failed = None
            group.progress_pct = None
        await self.db.commit()
        await self.db.refresh(group)
        return group

    async def delete(self, group_db_id: uuid.UUID) -> bool:
        group = await self.get(group_db_id)
        if group is None:
            return False
        await self.db.delete(group)
        await self.db.commit()
        return True

    async def list_groups(
        self,
        gateway_db_id: Optional[uuid.UUID] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> GroupListResponse:
        stmt = select(FloodLightGroup)
        count_stmt = select(func.count()).select_from(FloodLightGroup)
        if gateway_db_id:
            stmt = stmt.where(FloodLightGroup.gateway_id == gateway_db_id)
            count_stmt = count_stmt.where(FloodLightGroup.gateway_id == gateway_db_id)

        total = (await self.db.execute(count_stmt)).scalar_one()
        rows = (
            await self.db.execute(
                stmt.order_by(FloodLightGroup.group_id).offset(offset).limit(limit)
            )
        ).scalars().all()

        return GroupListResponse(
            total=total,
            items=[GroupRead.model_validate(r) for r in rows],
        )

    # ── MQTT-driven state update ──────────────────────────────────────────────

    async def update_from_state(
        self,
        site_id: str,
        gateway_id_str: str,
        group_id_str: str,
        parsed: ParsedGroupState,
    ) -> Optional[FloodLightGroup]:
        """Update group provisioning/state from incoming MQTT group state message."""
        gw = await self._resolve_gateway(site_id, gateway_id_str)
        if gw is None:
            return None

        group = await self._get_by_gateway_and_group_id(gw.id, group_id_str)
        if group is None:
            logger.warning(
                "FL group state for unknown group site=%s gw=%s group=%s",
                site_id,
                gateway_id_str,
                group_id_str,
            )
            return None

        if parsed.provisioning_status:
            group.provisioning_status = parsed.provisioning_status
        if parsed.active_member_count is not None:
            group.active_member_count = parsed.active_member_count
        if parsed.members_requested is not None:
            group.members_requested = parsed.members_requested
        if parsed.members_done is not None:
            group.members_done = parsed.members_done
        if parsed.members_failed is not None:
            group.members_failed = parsed.members_failed
        if parsed.pending is not None:
            group.pending = parsed.pending
        if parsed.progress_pct is not None:
            group.progress_pct = parsed.progress_pct

        await self.db.commit()
        await self.db.refresh(group)
        return group

    async def mark_provisioning_started(
        self, group_db_id: uuid.UUID, members_count: int
    ) -> Optional[FloodLightGroup]:
        """Mark group as provisioning in_progress (called when MQTT command is sent)."""
        group = await self.get(group_db_id)
        if group is None:
            return None
        group.provisioning_status = "in_progress"
        group.members_requested = members_count
        group.members_done = 0
        group.members_failed = 0
        group.progress_pct = 0
        await self.db.commit()
        await self.db.refresh(group)
        return group

    # ── Fence-zone mappings ───────────────────────────────────────────────────

    async def create_fence_mapping(
        self, data: FenceMappingCreate
    ) -> FenceZoneLightGroupMapping:
        if data.fence_asset_id is None and not data.fence_zone_label:
            raise ValueError(
                "Either fence_asset_id or fence_zone_label must be provided"
            )
        mapping = FenceZoneLightGroupMapping(
            fence_asset_id=data.fence_asset_id,
            fence_zone_label=data.fence_zone_label,
            light_group_id=data.light_group_id,
            enabled=data.enabled,
            auto_off_on_clear=data.auto_off_on_clear,
        )
        self.db.add(mapping)
        await self.db.commit()
        await self.db.refresh(mapping)
        return mapping

    async def list_fence_mappings(
        self, group_db_id: Optional[uuid.UUID] = None
    ) -> list[FenceZoneLightGroupMapping]:
        stmt = select(FenceZoneLightGroupMapping)
        if group_db_id:
            stmt = stmt.where(FenceZoneLightGroupMapping.light_group_id == group_db_id)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get_groups_for_fence_asset(
        self, fence_asset_id: uuid.UUID
    ) -> list[FloodLightGroup]:
        """Get all enabled flood light groups mapped to a fence asset."""
        result = await self.db.execute(
            select(FenceZoneLightGroupMapping).where(
                FenceZoneLightGroupMapping.fence_asset_id == fence_asset_id,
                FenceZoneLightGroupMapping.enabled == True,  # noqa: E712
            )
        )
        mappings = result.scalars().all()
        groups = []
        for m in mappings:
            group = await self.db.get(FloodLightGroup, m.light_group_id)
            if group:
                groups.append(group)
        return groups

    async def get_groups_for_fence_label(
        self, zone_label: str
    ) -> list[FloodLightGroup]:
        """Get all enabled flood light groups mapped to a fence zone label."""
        result = await self.db.execute(
            select(FenceZoneLightGroupMapping).where(
                FenceZoneLightGroupMapping.fence_zone_label == zone_label,
                FenceZoneLightGroupMapping.enabled == True,  # noqa: E712
            )
        )
        mappings = result.scalars().all()
        groups = []
        for m in mappings:
            group = await self.db.get(FloodLightGroup, m.light_group_id)
            if group:
                groups.append(group)
        return groups

    async def delete_fence_mapping(self, mapping_id: uuid.UUID) -> bool:
        mapping = await self.db.get(FenceZoneLightGroupMapping, mapping_id)
        if mapping is None:
            return False
        await self.db.delete(mapping)
        await self.db.commit()
        return True
