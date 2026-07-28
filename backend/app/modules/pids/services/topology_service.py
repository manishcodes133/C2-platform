"""Topology tree service."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import PIDSDevice, PIDSZone
from ..schemas.topology import TopologyNode


class TopologyService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def build(self, *, runtime_snapshots: list[dict], unit_ids: list[int] | None = None) -> TopologyNode:
        stmt = select(PIDSDevice).order_by(PIDSDevice.zone_id, PIDSDevice.address)
        if unit_ids is not None:
            stmt = stmt.where(PIDSDevice.network_manager_id.in_(unit_ids))
        devices = (await self.db.execute(stmt)).scalars().all()
        zones = (
            await self.db.execute(select(PIDSZone).order_by(PIDSZone.position))
        ).scalars().all()

        zone_nodes: dict[str | None, TopologyNode] = {}
        for zone in zones:
            zone_nodes[str(zone.id)] = TopologyNode(
                id=f"zone:{zone.id}",
                kind="zone",
                label=zone.name,
                status="healthy",
                detail={"position": zone.position},
                children=[],
            )
        unassigned = TopologyNode(
            id="zone:unassigned",
            kind="zone",
            label="Unassigned",
            status="healthy",
            detail={},
            children=[],
        )

        for device in devices:
            node = TopologyNode(
                id=f"device:{device.id}",
                kind="device",
                label=f"{device.model} #{device.address}",
                status=device.status,
                detail={
                    "family": device.family,
                    "model": device.model,
                    "address": device.address,
                    "connected": device.is_connected,
                },
                children=[],
            )
            container = (
                zone_nodes.get(str(device.zone_id)) if device.zone_id else unassigned
            )
            container.children.append(node)

        # Roll status up: worst-of-children
        def rollup(node: TopologyNode) -> str:
            ranking = {"offline": 0, "healthy": 1, "warning": 2, "alarm": 3}
            worst = ranking.get(node.status, 1)
            for child in node.children:
                s = rollup(child)
                worst = max(worst, ranking.get(s, 1))
            node.status = next(k for k, v in ranking.items() if v == worst)
            return node.status

        # Overall status derived from runtimes
        connected_count = sum(1 for rs in runtime_snapshots if rs.get("state") == "connected")
        total_runtimes = len(runtime_snapshots) if runtime_snapshots else 1

        overall_status = "healthy"
        if total_runtimes == 0:
            overall_status = "offline"
        elif connected_count == 0:
            overall_status = "warning"
        elif connected_count < total_runtimes:
            overall_status = "warning"

        root = TopologyNode(
            id="root",
            kind="network",
            label="PIDS Network Manager(s)",
            status=overall_status,
            detail={"unit_ids": unit_ids} if unit_ids else {},
            children=list(zone_nodes.values()) + ([unassigned] if unassigned.children else []),
        )

        for child in root.children:
            rollup(child)
        return root
