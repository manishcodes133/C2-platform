"""
Camera Sync Service
===================
Synchronizes cameras between VMS providers and local database.
Handles periodic syncing, status updates, and event polling.
"""

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from .camera_service import CameraService
from .stream_service import get_stream_service
from ..adapters import get_vms_provider
from ..config import get_vms_config

logger = logging.getLogger(__name__)


class SyncService:
    """
    Camera synchronization service.
    
    Responsibilities:
    - Initial camera discovery and database population
    - Periodic status updates
    - MediaMTX stream registration
    - Event polling (for providers without push events)
    
    Usage:
        service = SyncService(db_session)
        
        # Initial sync
        await service.sync_cameras()
        
        # Start background sync
        await service.start_background_sync()
    """
    
    def __init__(self, db: AsyncSession):
        """
        Initialize sync service.
        
        Args:
            db: SQLAlchemy async session
        """
        self.db = db
        self.config = get_vms_config()
        self._sync_task: Optional[asyncio.Task] = None
        self._status_task: Optional[asyncio.Task] = None
        self._running = False
    
    # ─── Camera Sync ──────────────────────────────────────────────────────────
    
    async def sync_cameras(self) -> dict:
        """
        Sync cameras from VMS provider to database and MediaMTX.
        
        Returns:
            Sync statistics
        """
        provider = get_vms_provider()
        camera_service = CameraService(self.db)
        stream_service = get_stream_service()
        
        stats = {
            "provider": provider.provider_name,
            "synced_at": datetime.now(timezone.utc).isoformat(),
            "cameras": {"created": 0, "updated": 0, "skipped": 0},
            "streams": {"registered": 0, "failed": 0, "skipped": 0},
        }
        
        try:
            # Get cameras from provider
            logger.info(f"Syncing cameras from {provider.provider_name}")
            cameras = await provider.get_cameras_with_details()
            
            if not cameras:
                logger.warning("No cameras returned from provider")
                return stats
            
            logger.info(f"Found {len(cameras)} cameras from {provider.provider_name}")
            
            # Sync to database
            db_stats = await camera_service.sync_from_provider(
                provider_name=provider.provider_name,
                provider_cameras=cameras[:4],
            )
            stats["cameras"] = db_stats
            
            # Register with MediaMTX
            stream_stats = await stream_service.mediamtx.register_cameras(cameras[:4])
            stats["streams"] = stream_stats
            
            logger.info(f"Camera sync complete: {stats}")
            return stats
            
        except Exception as e:
            logger.error(f"Camera sync failed: {e}")
            stats["error"] = str(e)
            return stats
    
    async def sync_camera_hierarchy(self) -> dict:
        """
        Sync camera hierarchy (management/recording servers).
        
        Creates server structure for hierarchical camera tree.
        """
        provider = get_vms_provider()
        
        # Check if provider supports hierarchy
        if not hasattr(provider, "get_cameras_by_management_server"):
            return {"status": "not_supported"}
        
        try:
            hierarchy = await provider.get_cameras_by_management_server()
            
            # TODO: Persist hierarchy to database
            # For now, just return the structure
            
            return {
                "status": "success",
                "servers": len(hierarchy),
                "hierarchy": hierarchy,
            }
            
        except Exception as e:
            logger.error(f"Hierarchy sync failed: {e}")
            return {"status": "error", "error": str(e)}
    
    # ─── Status Updates ───────────────────────────────────────────────────────
    
    async def update_statuses(self) -> dict:
        """
        Update camera statuses from provider.
        
        Returns:
            Status update statistics
        """
        provider = get_vms_provider()
        camera_service = CameraService(self.db)
        
        stats = {
            "updated": 0,
            "unchanged": 0,
            "errors": 0,
        }
        
        try:
            statuses = await provider.get_all_status()
            
            for status in statuses:
                camera_id = status.get("camera_id")
                new_status = status.get("status", "unknown")
                is_recording = status.get("is_recording", False)
                
                # Find camera in database
                camera = await camera_service.get_camera_by_provider_id(
                    provider.provider_name,
                    camera_id,
                )
                
                if camera and camera.status != new_status:
                    await camera_service.update_camera_status(
                        camera.id,
                        new_status,
                        is_recording,
                    )
                    stats["updated"] += 1
                else:
                    stats["unchanged"] += 1
            
            return stats
            
        except Exception as e:
            logger.error(f"Status update failed: {e}")
            stats["error"] = str(e)
            return stats
    
    # ─── Background Tasks ─────────────────────────────────────────────────────
    
    async def start_background_sync(self) -> None:
        """
        Start background sync tasks.
        
        Runs periodic:
        - Camera sync (every sync_interval_seconds)
        - Status updates (every 30 seconds)
        """
        if self._running:
            logger.warning("Background sync already running")
            return
        
        self._running = True
        
        # Camera sync task
        self._sync_task = asyncio.create_task(self._sync_loop())
        
        # Status update task
        self._status_task = asyncio.create_task(self._status_loop())
        
        logger.info("Background sync tasks started")
    
    async def stop_background_sync(self) -> None:
        """Stop background sync tasks."""
        self._running = False
        
        if self._sync_task:
            self._sync_task.cancel()
            try:
                await self._sync_task
            except asyncio.CancelledError:
                pass
        
        if self._status_task:
            self._status_task.cancel()
            try:
                await self._status_task
            except asyncio.CancelledError:
                pass
        
        logger.info("Background sync tasks stopped")
    
    async def _sync_loop(self) -> None:
        """Background camera sync loop."""
        while self._running:
            try:
                await asyncio.sleep(self.config.sync_interval_seconds)
                await self.sync_cameras()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Sync loop error: {e}")
                await asyncio.sleep(60)  # Wait before retry
    
    async def _status_loop(self) -> None:
        """Background status update loop."""
        while self._running:
            try:
                await asyncio.sleep(30)  # Update every 30 seconds
                await self.update_statuses()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Status loop error: {e}")
                await asyncio.sleep(10)  # Wait before retry
