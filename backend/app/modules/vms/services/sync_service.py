# """
# Camera Sync Service
# ===================
# Synchronises cameras between the active VMS provider and the local database,
# and registers their streams with MediaMTX. Provider resolution always goes
# through :class:`VMSService`; this module never resolves a provider itself.
# """

# from __future__ import annotations

# import asyncio
# import logging
# import os
# from datetime import datetime, timezone
# from typing import Optional

# from sqlalchemy.ext.asyncio import AsyncSession

# from ..adapters import VMSProviderError, get_vms_provider
# from .camera_service import CameraService
# from .stream_service import get_stream_service
# from .vms_service import VMSService

# logger = logging.getLogger(__name__)


# def _interval_seconds(name: str, default: int) -> int:
#     raw = os.getenv(name)
#     if not raw:
#         return default
#     try:
#         return max(1, int(raw))
#     except ValueError:
#         return default


# class SyncService:
#     """Background camera sync orchestrator.

#     All provider access is delegated to :class:`VMSService`, so the sync loop
#     is identical across providers and gains anything VMSService gains (cache
#     invalidation, metadata updates, …) for free.
#     """

#     def __init__(self, db: AsyncSession):
#         self.db = db
#         self.vms = VMSService(db)
#         self._sync_interval = _interval_seconds("VMS_SYNC_INTERVAL", 300)
#         self._status_interval = _interval_seconds("VMS_STATUS_INTERVAL", 30)
#         self._sync_task: Optional[asyncio.Task] = None
#         self._status_task: Optional[asyncio.Task] = None
#         self._running = False

#     # ─── Camera Sync ──────────────────────────────────────────────────────────

#     # async def sync_cameras(self) -> dict:
#     #     """Fetch cameras from the active provider, persist, and register streams."""
#     #     camera_service = CameraService(self.db)
#     #     stream_service = get_stream_service()

#     #     stats: dict = {
#     #         "synced_at": datetime.now(timezone.utc).isoformat(),
#     #         "cameras": {"created": 0, "updated": 0, "skipped": 0},
#     #         "streams": {"registered": 0, "failed": 0, "skipped": 0},
#     #     }

#     #     try:
#     #         config = await self.vms.get_active_configuration()
#     #         if config is None:
#     #             stats["status"] = "no_configuration"
#     #             return stats
#     #         provider_name = config.provider
#     #         stats["provider"] = provider_name

#     #         cameras = await self.vms.list_cameras_with_details()
#     #         if not cameras:
#     #             logger.info("Sync: provider returned no cameras")
#     #             return stats

#     #         logger.info("Sync: %d cameras from %s", len(cameras), provider_name)
#     #         stats["cameras"] = await camera_service.sync_from_provider(
#     #             provider_name=provider_name,
#     #             provider_cameras=cameras,
#     #         )
#     #         stats["streams"] = await stream_service.mediamtx.register_cameras(cameras)

#     #         await self.vms.record_successful_sync(camera_count=len(cameras))
#     #         return stats

#     #     except VMSProviderError as exc:
#     #         logger.warning("Sync skipped: %s", exc)
#     #         stats["status"] = "no_provider"
#     #         stats["error"] = str(exc)
#     #         return stats
#     #     except Exception as exc:  # noqa: BLE001 - reported in stats
#     #         logger.error("Camera sync failed: %s", exc)
#     #         stats["error"] = str(exc)
#     #         return stats

#     async def sync_cameras(self) -> dict:
#         """
#         Sync cameras from VMS provider to database and MediaMTX.
        
#         Returns:
#             Sync statistics
#         """
#         # provider = get_vms_provider()
#         provider = await self.vms.get_active_provider()
#         camera_service = CameraService(self.db)
#         stream_service = get_stream_service()
        
#         stats = {
#             "provider": provider.provider_name,
#             "synced_at": datetime.now(timezone.utc).isoformat(),
#             "cameras": {"created": 0, "updated": 0, "skipped": 0},
#             "streams": {"registered": 0, "failed": 0, "skipped": 0},
#         }
        
#         try:
#             # Get cameras from provider
#             logger.info(f"Syncing cameras from {provider.provider_name}")
#             cameras = await provider.get_cameras_with_details()
            
#             if not cameras:
#                 logger.warning("No cameras returned from provider")
#                 return stats
            
#             logger.info(f"Found {len(cameras)} cameras from {provider.provider_name}")
            
#             # Sync to database
#             db_stats = await camera_service.sync_from_provider(
#                 provider_name=provider.provider_name,
#                 provider_cameras=cameras[:4],
#             )
#             stats["cameras"] = db_stats
            
#             # Register with MediaMTX
#             stream_stats = await stream_service.mediamtx.register_cameras(cameras[:4])
#             stats["streams"] = stream_stats
            
#             logger.info(f"Camera sync complete: {stats}")
#             return stats
            
#         except Exception as e:
#             logger.error(f"Camera sync failed: {e}")
#             stats["error"] = str(e)
#             return stats

#     async def sync_camera_hierarchy(self) -> dict:
#         """Pull hierarchy from the provider, if it exposes one."""
#         try:
#             hierarchy = await self.vms.get_management_servers()
#         except VMSProviderError as exc:
#             return {"status": "no_provider", "error": str(exc)}
#         if not hierarchy:
#             return {"status": "not_supported"}
#         return {"status": "success", "servers": len(hierarchy), "hierarchy": hierarchy}

#     # ─── Status Updates ───────────────────────────────────────────────────────

#     async def update_statuses(self) -> dict:
#         """Refresh per-camera connection / recording status from the provider."""
#         camera_service = CameraService(self.db)
#         stats = {"updated": 0, "unchanged": 0, "errors": 0}

#         try:
#             provider = await self.vms.get_active_provider()
#         except VMSProviderError as exc:
#             stats["error"] = str(exc)
#             return stats

#         try:
#             statuses = await provider.get_all_status()
#         except Exception as exc:  # noqa: BLE001 - reported in stats
#             logger.error("get_all_status failed: %s", exc)
#             stats["error"] = str(exc)
#             return stats

#         for status in statuses:
#             camera_id = status.get("camera_id")
#             new_status = status.get("status", "unknown")
#             is_recording = status.get("is_recording", False)
#             camera = await camera_service.get_camera_by_provider_id(
#                 provider.provider_name, camera_id
#             )
#             if camera and camera.status != new_status:
#                 await camera_service.update_camera_status(camera.id, new_status, is_recording)
#                 stats["updated"] += 1
#             else:
#                 stats["unchanged"] += 1
#         return stats

#     # ─── Background tasks ─────────────────────────────────────────────────────

#     async def start_background_sync(self) -> None:
#         if self._running:
#             return
#         self._running = True
#         self._sync_task = asyncio.create_task(self._sync_loop())
#         self._status_task = asyncio.create_task(self._status_loop())
#         logger.info(
#             "Background VMS sync started: sync_every=%ss status_every=%ss",
#             self._sync_interval,
#             self._status_interval,
#         )

#     async def stop_background_sync(self) -> None:
#         self._running = False
#         for task in (self._sync_task, self._status_task):
#             if task is None:
#                 continue
#             task.cancel()
#             try:
#                 await task
#             except asyncio.CancelledError:
#                 pass
#         logger.info("Background VMS sync stopped")

#     async def _sync_loop(self) -> None:
#         while self._running:
#             try:
#                 await asyncio.sleep(self._sync_interval)
#                 await self.sync_cameras()
#             except asyncio.CancelledError:
#                 break
#             except Exception as exc:  # noqa: BLE001 - keep loop alive
#                 logger.error("Sync loop error: %s", exc)
#                 await asyncio.sleep(60)

#     async def _status_loop(self) -> None:
#         while self._running:
#             try:
#                 await asyncio.sleep(self._status_interval)
#                 await self.update_statuses()
#             except asyncio.CancelledError:
#                 break
#             except Exception as exc:  # noqa: BLE001 - keep loop alive
#                 logger.error("Status loop error: %s", exc)
#                 await asyncio.sleep(10)







"""
Camera Sync Service
===================
Synchronises cameras between the active VMS provider and the local database,
and registers their streams with MediaMTX. Provider resolution always goes
through :class:`VMSService`; this module never resolves a provider itself.
"""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import VMSConfiguration
from ..adapters import VMSProviderError
from .camera_service import CameraService
from .vms_service import VMSService

logger = logging.getLogger(__name__)


def _interval_seconds(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        return max(1, int(raw))
    except ValueError:
        return default


class SyncService:
    """Background camera sync orchestrator.

    All provider access is delegated to :class:`VMSService`, so the sync loop
    is identical across providers and gains anything VMSService gains (cache
    invalidation, metadata updates, …) for free.
    """

    def __init__(self, db: AsyncSession):
        self.db = db
        self.vms = VMSService(db)
        self._sync_interval = _interval_seconds("VMS_SYNC_INTERVAL", 300)
        self._status_interval = _interval_seconds("VMS_STATUS_INTERVAL", 30)
        self._sync_task: Optional[asyncio.Task] = None
        self._status_task: Optional[asyncio.Task] = None
        self._running = False

    # ─── Camera Sync ──────────────────────────────────────────────────────────

    async def sync_cameras(self, config_id: Optional[UUID] = None) -> dict:
        """Fetch provider catalog, store in Redis, update selected cameras in DB."""
        camera_service = CameraService(self.db)

        stats: dict = {
            "synced_at": datetime.now(timezone.utc).isoformat(),
            "configs_synced": 0,
            "catalog": {"count": 0, "redis_stored": False},
            "managed": {"updated": 0, "inactive": 0},
            "streams": {
                "managed_camera_count": 0,
                "media_mtx_paths_expected": 0,
                "media_mtx_paths_created": 0,
                "media_mtx_paths_removed": 0,
                "media_mtx_registration_failures": 0,
            },
        }

        logger.info("SyncService: beginning camera sync (scope: %s)", config_id or "all_configurations")

        try:
            if config_id is not None:
                config = await self.vms._load_config(config_id)
                configs = [config] if config else []
            else:
                configs = await self.vms.get_all_enabled_configurations()
                if not configs:
                    res = await self.db.execute(
                        select(VMSConfiguration).order_by(VMSConfiguration.created_at.asc())
                    )
                    configs = list(res.scalars().all())

            logger.info(
                "SyncService: found %d configurations to sync: %s",
                len(configs),
                [{"id": str(c.id), "name": c.name, "provider": c.provider} for c in configs],
            )

            if not configs:
                stats["status"] = "no_configuration"
                return stats

            total_catalog = 0
            total_updated = 0
            total_inactive = 0

            for cfg in configs:
                try:
                    logger.info("SyncService: syncing config '%s' (id=%s, provider=%s)", cfg.name, cfg.id, cfg.provider)
                    cameras = await self.vms.list_cameras_with_details(config_id=cfg.id)
                    logger.info("Sync: %d cameras fetched from %s (config=%s)", len(cameras), cfg.provider, cfg.id)
                    sync_stats = await camera_service.sync_from_provider(
                        provider_name=cfg.provider,
                        provider_cameras=cameras,
                        config_id=cfg.id,
                    )
                    total_catalog += sync_stats.get("catalog_count", 0)
                    total_updated += sync_stats.get("updated", 0)
                    total_inactive += sync_stats.get("inactive", 0)
                    stats["configs_synced"] += 1
                    await self.vms.record_successful_sync(camera_count=len(cameras), config_id=cfg.id)
                except Exception as exc:
                    logger.exception("SyncService: failed to sync config %s (%s): %s", cfg.name, cfg.id, exc)

            stats["catalog"] = {
                "count": total_catalog,
                "redis_stored": True,
            }
            stats["managed"] = {
                "updated": total_updated,
                "inactive": total_inactive,
            }
            stats["streams"] = await camera_service.reconcile_mediamtx(config_id=config_id)
            stats["status"] = "success"
            return stats

        except Exception as exc:  # noqa: BLE001 - reported in stats
            logger.exception("Camera sync failed with error: %s", exc)
            stats["error"] = str(exc)
            return stats

    async def sync_camera_hierarchy(self, config_id: Optional[UUID] = None) -> dict:
        """Pull hierarchy from the provider, if it exposes one."""
        try:
            hierarchy = await self.vms.get_management_servers(config_id=config_id)
        except VMSProviderError as exc:
            return {"status": "no_provider", "error": str(exc)}
        if not hierarchy:
            return {"status": "not_supported"}
        return {"status": "success", "servers": len(hierarchy), "hierarchy": hierarchy}

    # ─── Status Updates ───────────────────────────────────────────────────────

    async def update_statuses(self) -> dict:
        """Refresh per-camera connection / recording status across all enabled providers."""
        camera_service = CameraService(self.db)
        stats = {"updated": 0, "unchanged": 0, "errors": 0}

        try:
            configs = await self.vms.get_all_enabled_configurations()
            if not configs:
                res = await self.db.execute(
                    select(VMSConfiguration).order_by(VMSConfiguration.created_at.asc())
                )
                configs = list(res.scalars().all())
        except Exception as exc:
            stats["error"] = str(exc)
            return stats

        for cfg in configs:
            try:
                provider = await self.vms.get_provider_for(cfg.id)
                statuses = await provider.get_all_status()
                for status in statuses:
                    camera_id = status.get("camera_id")
                    new_status = status.get("status", "unknown")
                    is_recording = status.get("is_recording", False)
                    camera = await camera_service.get_camera_by_provider_id(
                        provider=cfg.provider,
                        provider_camera_id=camera_id,
                        config_id=cfg.id,
                    )
                    if camera and camera.status != new_status:
                        await camera_service.update_camera_status(camera.id, new_status, is_recording)
                        stats["updated"] += 1
                    else:
                        stats["unchanged"] += 1
            except Exception as exc:  # noqa: BLE001
                logger.warning("Status update failed for config %s: %s", cfg.name, exc)
                stats["errors"] += 1

        # Also pull fresh events from enabled providers during background status refresh
        try:
            await self.vms.sync_events_from_provider()
        except Exception as exc:
            logger.warning("Background sync_events_from_provider error (non-fatal): %s", exc)

        return stats

    # ─── Background tasks ─────────────────────────────────────────────────────

    async def start_background_sync(self) -> None:
        if self._running:
            return
        self._running = True
        self._sync_task = asyncio.create_task(self._sync_loop())
        self._status_task = asyncio.create_task(self._status_loop())
        logger.info(
            "Background VMS sync started: sync_every=%ss status_every=%ss",
            self._sync_interval,
            self._status_interval,
        )

    async def stop_background_sync(self) -> None:
        self._running = False
        for task in (self._sync_task, self._status_task):
            if task is None:
                continue
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        logger.info("Background VMS sync stopped")

    async def _sync_loop(self) -> None:
        while self._running:
            try:
                await asyncio.sleep(self._sync_interval)
                await self.sync_cameras()
            except asyncio.CancelledError:
                break
            except Exception as exc:  # noqa: BLE001 - keep loop alive
                logger.error("Sync loop error: %s", exc)
                await asyncio.sleep(60)

    async def _status_loop(self) -> None:
        while self._running:
            try:
                await asyncio.sleep(self._status_interval)
                await self.update_statuses()
            except asyncio.CancelledError:
                break
            except Exception as exc:  # noqa: BLE001 - keep loop alive
                logger.error("Status loop error: %s", exc)
                await asyncio.sleep(10)
