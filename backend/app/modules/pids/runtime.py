"""
PIDS runtime — process-wide singleton wiring the NMI client, event
processor, and settings together. Started from ``app.main`` at FastAPI
startup and stopped at shutdown.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from .client import NMIClient
from .config import PIDSSettings, load_settings
from .services.event_processor import EventProcessor

from sqlalchemy import select
from app.database import AsyncSessionLocal
import uuid
from app.models import Asset

logger = logging.getLogger(__name__)


class PIDSRuntime:
    """Lifecycle owner for a single PIDS NMI connection."""

    def __init__(self, settings: PIDSSettings, asset_id: uuid.UUID) -> None:
        self._settings = settings
        self.asset_id = asset_id
        self._processor = EventProcessor(network_manager_id=self._settings.unit_id, asset_id=self.asset_id)
        self._client = NMIClient(self._settings, self._processor, asset_id=self.asset_id)

    @property
    def settings(self) -> PIDSSettings:
        return self._settings

    @property
    def client(self) -> NMIClient:
        return self._client

    def snapshot(self) -> dict:
        return self._client.snapshot()

    async def start(self) -> None:
        logger.info(
            "pids.runtime.start host=%s port=%d unit=%d enabled=%s asset_id=%s",
            self._settings.host,
            self._settings.port,
            self._settings.unit_id,
            self._settings.enabled,
            self.asset_id
        )
        if self._settings.enabled:
            await self._client.start()

    async def stop(self) -> None:
        logger.info("pids.runtime.stop unit=%d", self._settings.unit_id)
        await self._client.stop()


class PIDSManager:
    """Manages multiple PIDS runtimes (one per PIDS_NODE asset)."""

    def __init__(self):
        self.runtimes: dict[uuid.UUID, PIDSRuntime] = {}
        self.default_settings = load_settings()

    async def start_all(self):
        """Discovers ACTIVE PIDS_NODE assets from DB and starts a runtime for each.

        Only assets with status='ACTIVE' get a TCP connection.
        INACTIVE assets are intentionally skipped — no TCP socket is opened.
        If no PIDS_NODE asset exists in the DB, a default active PIDS Node asset is created
        so that live NMS Simulator connection on host:port is established out-of-the-box.
        """
        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(Asset).where(
                    Asset.type == "PIDS_NODE",
                )
            )
            all_pids_assets = result.scalars().all()

            if not all_pids_assets and self.default_settings.enabled:
                default_asset = Asset(
                    id=uuid.uuid4(),
                    name="PIDS Node 1",
                    type="PIDS_NODE",
                    status="ACTIVE",
                    ip_address=self.default_settings.host,
                    port=self.default_settings.port,
                )
                db.add(default_asset)
                try:
                    await db.commit()
                    await db.refresh(default_asset)
                    assets = [default_asset]
                except Exception as exc:
                    await db.rollback()
                    logger.warning("Could not create default PIDS_NODE asset: %s", exc)
                    assets = []
            else:
                assets = [a for a in all_pids_assets if getattr(a, "status", "ACTIVE") == "ACTIVE"]

        for asset in assets:
            if asset.ip_address and asset.port:
                await self.start_runtime(asset)

    async def start_runtime(self, asset: Asset):
        from app.licensing.runtime import require_capabilities
        await require_capabilities("pids")
        """Starts (or restarts) a runtime for a single asset.

        If the asset status is INACTIVE the existing runtime is stopped and
        no new TCP connection is established.
        """
        # Stop any existing runtime for this asset first
        if asset.id in self.runtimes:
            await self.stop_runtime(asset.id)

        # Do NOT establish a TCP connection for INACTIVE assets
        is_active = getattr(asset, "status", "ACTIVE") == "ACTIVE"
        if not is_active:
            logger.info(
                "pids.runtime.skip_inactive asset_id=%s host=%s port=%d (status=INACTIVE)",
                asset.id, asset.ip_address, asset.port,
            )
            return

        unit_id = asset.port - 849 if asset.port else 1
        host = str(asset.ip_address).strip() if asset.ip_address else "127.0.0.1"
        settings = PIDSSettings(
            enabled=True,
            host=host,
            port=asset.port,
            unit_id=unit_id,
        )
        runtime = PIDSRuntime(settings, asset.id)
        self.runtimes[asset.id] = runtime
        await runtime.start()

    async def stop_runtime(self, asset_id: uuid.UUID):
        if asset_id in self.runtimes:
            await self.runtimes[asset_id].stop()
            del self.runtimes[asset_id]

    async def stop_all(self):
        for runtime in list(self.runtimes.values()):
            await runtime.stop()
        self.runtimes.clear()

    def get_runtime(self, asset_id: uuid.UUID) -> Optional[PIDSRuntime]:
        return self.runtimes.get(asset_id)

    async def poll_devices(self, asset_ids: list[uuid.UUID] | None = None) -> int:
        """Triggers manual/on-demand device discovery across matching active runtimes."""
        runtimes = [r for id, r in self.runtimes.items() if not asset_ids or id in asset_ids]
        count = 0
        for r in runtimes:
            state_val = getattr(r.client.state, "value", r.client.state)
            if r.client and state_val == "connected":
                await r.client.poll_devices()
                count += 1
        return count


_manager: Optional[PIDSManager] = None


async def start_runtime() -> None:
    global _manager
    if _manager is None:
        _manager = PIDSManager()
        await _manager.start_all()

async def stop_runtime() -> None:
    global _manager
    if _manager is not None:
        try:
            await _manager.stop_all()
        finally:
            _manager = None


def get_runtime(asset_id: uuid.UUID = None) -> Optional[PIDSRuntime]:
    """Returns the first runtime if no asset_id is provided, otherwise the specific one."""
    if _manager is None:
        return None
    if asset_id:
        return _manager.get_runtime(asset_id)
    if _manager.runtimes:
        return next(iter(_manager.runtimes.values()))
    return None

def get_runtimes(asset_ids: list[uuid.UUID] = None) -> list[PIDSRuntime]:
    """Returns matching runtimes for the given asset_ids, or all if none provided."""
    if _manager is None:
        return []
    if not asset_ids:
        return list(_manager.runtimes.values())
    return [r for id, r in _manager.runtimes.items() if id in asset_ids]
