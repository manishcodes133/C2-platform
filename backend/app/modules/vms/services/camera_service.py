"""
Camera Service
==============
Business logic for camera operations.
Bridges providers with database persistence.
"""

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import VMSCamera, VMSCameraGroup
from .mediamtx_manager import get_mediamtx_manager
from ..schemas import (
    CameraCreate, CameraUpdate, CameraResponse, CameraStatus,
    CameraGroupCreate, CameraGroupResponse, CameraWithGroup,
)

logger = logging.getLogger(__name__)


class CameraService:
    """
    Service layer for camera management.
    
    Responsibilities:
    - CRUD operations on cameras and groups
    - Syncing cameras from providers to database
    - Status tracking and health monitoring
    """
    
    def __init__(self, db: AsyncSession):
        self.db = db

    @staticmethod
    def _to_camera_with_group(camera: VMSCamera) -> CameraWithGroup:
        return CameraWithGroup(
            **CameraResponse.model_validate(camera).model_dump(),
            group_name=camera.group.name if camera.group else None,
        )
    
    # ─── Camera Groups ────────────────────────────────────────────────────────
    
    async def get_groups(self) -> list[CameraGroupResponse]:
        """Get all camera groups."""
        result = await self.db.execute(
            select(VMSCameraGroup).order_by(VMSCameraGroup.name)
        )
        groups = result.scalars().all()
        return [CameraGroupResponse.model_validate(g) for g in groups]
    
    async def get_group(self, group_id: UUID) -> Optional[CameraGroupResponse]:
        """Get a single camera group."""
        result = await self.db.execute(
            select(VMSCameraGroup).where(VMSCameraGroup.id == group_id)
        )
        group = result.scalar_one_or_none()
        return CameraGroupResponse.model_validate(group) if group else None
    
    async def create_group(self, data: CameraGroupCreate) -> CameraGroupResponse:
        """Create a new camera group."""
        group = VMSCameraGroup(**data.model_dump())
        self.db.add(group)
        await self.db.commit()
        await self.db.refresh(group)
        return CameraGroupResponse.model_validate(group)
    
    async def get_or_create_group(self, name: str, location: Optional[str] = None) -> VMSCameraGroup:
        """Get existing group by name or create new one."""
        result = await self.db.execute(
            select(VMSCameraGroup).where(VMSCameraGroup.name == name)
        )
        group = result.scalar_one_or_none()
        
        if not group:
            group = VMSCameraGroup(name=name, location=location)
            self.db.add(group)
            await self.db.commit()
            await self.db.refresh(group)
        
        return group
    
    # ─── Cameras ──────────────────────────────────────────────────────────────
    
    async def get_cameras(
        self,
        group_id: Optional[UUID] = None,
        status: Optional[str] = None,
        provider: Optional[str] = None,
        is_selected: Optional[bool] = None,
    ) -> list[CameraWithGroup]:
        """
        Get cameras with optional filtering.
        Returns cameras with group information.
        """
        query = select(VMSCamera).options(selectinload(VMSCamera.group))
        
        if group_id:
            query = query.where(VMSCamera.group_id == group_id)
        if status:
            query = query.where(VMSCamera.status == status)
        if provider:
            query = query.where(VMSCamera.provider == provider)
        if is_selected is not None:
            query = query.where(VMSCamera.is_selected.is_(is_selected))
        
        query = query.order_by(VMSCamera.name)
        result = await self.db.execute(query)
        cameras = result.scalars().all()
        
        return [self._to_camera_with_group(cam) for cam in cameras]
    
    async def get_camera(self, camera_id: UUID) -> Optional[CameraWithGroup]:
        """Get a single camera by ID."""
        result = await self.db.execute(
            select(VMSCamera)
            .options(selectinload(VMSCamera.group))
            .where(VMSCamera.id == camera_id)
        )
        camera = result.scalar_one_or_none()
        
        if not camera:
            return None
        
        return self._to_camera_with_group(camera)

    async def get_catalog(
        self,
        page: int = 1,
        page_size: int = 50,
        search: Optional[str] = None,
        provider: Optional[str] = None,
        status: Optional[str] = None,
        is_selected: Optional[bool] = None,
    ) -> dict:
        """Paginated camera catalog backed by the local database."""
        page = max(1, page)
        page_size = max(1, min(page_size, 200))
        offset = (page - 1) * page_size

        filters = []
        if provider:
            filters.append(VMSCamera.provider == provider)
        if status:
            filters.append(VMSCamera.status == status)
        if is_selected is not None:
            filters.append(VMSCamera.is_selected.is_(is_selected))
        if search:
            term = f"%{search.strip()}%"
            filters.append(
                or_(
                    VMSCamera.name.ilike(term),
                    VMSCamera.provider_camera_id.ilike(term),
                    VMSCamera.location.ilike(term),
                )
            )

        count_query = select(func.count(VMSCamera.id))
        data_query = select(VMSCamera).options(selectinload(VMSCamera.group))
        if filters:
            count_query = count_query.where(*filters)
            data_query = data_query.where(*filters)

        total_result = await self.db.execute(count_query)
        total = int(total_result.scalar() or 0)

        result = await self.db.execute(
            data_query.order_by(VMSCamera.name).offset(offset).limit(page_size)
        )
        items = result.scalars().all()

        return {
            "items": [self._to_camera_with_group(cam) for cam in items],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    async def get_catalog_counts(self, provider: Optional[str] = None) -> dict:
        provider_filter = [VMSCamera.provider == provider] if provider else []

        provider_count_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(*provider_filter)
        )
        managed_count_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(
                *provider_filter,
                VMSCamera.is_selected.is_(True),
            )
        )
        return {
            "provider_cameras": int(provider_count_result.scalar() or 0),
            "managed_cameras": int(managed_count_result.scalar() or 0),
        }

    async def set_camera_selected(self, camera_id: UUID, is_selected: bool) -> Optional[CameraWithGroup]:
        """Set managed state for one camera and persist it."""
        result = await self.db.execute(
            select(VMSCamera).where(VMSCamera.id == camera_id)
        )
        camera = result.scalar_one_or_none()
        if not camera:
            return None

        camera.is_selected = is_selected
        camera.updated_at = datetime.now(timezone.utc)
        await self.db.commit()

        if is_selected:
            await self._reconcile_selected_camera(camera_id)
        else:
            await self._remove_camera_path(camera_id)

        return await self.get_camera(camera_id)

    async def replace_selection(self, camera_ids: list[UUID]) -> dict:
        """Replace managed-camera set atomically with the provided IDs."""
        desired_ids = {cid for cid in camera_ids}

        existing_selected_result = await self.db.execute(
            select(VMSCamera.id).where(VMSCamera.is_selected.is_(True))
        )
        current_selected_ids = {row[0] for row in existing_selected_result.all()}

        if desired_ids:
            existing_desired_result = await self.db.execute(
                select(VMSCamera.id).where(VMSCamera.id.in_(desired_ids))
            )
            found_ids = {row[0] for row in existing_desired_result.all()}
            missing_ids = desired_ids - found_ids
            if missing_ids:
                missing_list = ", ".join(str(mid) for mid in sorted(missing_ids, key=str))
                raise ValueError(f"Unknown camera IDs: {missing_list}")

        to_select = desired_ids - current_selected_ids
        to_deselect = current_selected_ids - desired_ids

        if to_select:
            await self.db.execute(
                update(VMSCamera)
                .where(VMSCamera.id.in_(to_select))
                .values(is_selected=True, updated_at=datetime.now(timezone.utc))
            )
        if to_deselect:
            await self.db.execute(
                update(VMSCamera)
                .where(VMSCamera.id.in_(to_deselect))
                .values(is_selected=False, updated_at=datetime.now(timezone.utc))
            )
        await self.db.commit()

        await self._reconcile_selected_cameras(list(to_select))
        await self._remove_camera_paths(list(to_deselect))

        counts = await self.get_catalog_counts()
        return {
            "selected": len(to_select),
            "deselected": len(to_deselect),
            "managed_cameras": counts["managed_cameras"],
        }

    async def reconcile_mediamtx(self, provider: Optional[str] = None) -> dict:
        """Converge MediaMTX paths to the current DB managed-camera state."""
        provider_filter = [VMSCamera.provider == provider] if provider else []

        selected_result = await self.db.execute(
            select(VMSCamera).where(
                *provider_filter,
                VMSCamera.is_selected.is_(True),
                VMSCamera.status != "inactive",
                VMSCamera.stream_url.isnot(None),
            )
        )
        selected_cameras = selected_result.scalars().all()

        register_payload = [
            {"id": str(cam.id), "stream_url": cam.stream_url}
            for cam in selected_cameras
            if cam.stream_url
        ]

        mediamtx = get_mediamtx_manager()
        register_stats = await mediamtx.register_cameras(register_payload)

        all_ids_result = await self.db.execute(
            select(VMSCamera.id).where(*provider_filter)
        )
        scoped_ids = {str(row[0]) for row in all_ids_result.all()}
        selected_ids = {str(cam.id) for cam in selected_cameras}
        stale_ids = scoped_ids - selected_ids

        existing_paths = await mediamtx.list_paths()
        stale_paths = []
        for path in existing_paths:
            if not path.name.startswith("camera_"):
                continue
            path_camera_id = path.name.replace("camera_", "", 1)
            if path_camera_id in stale_ids:
                stale_paths.append(path.name)

        removed = 0
        for path_name in stale_paths:
            if await mediamtx.remove_path(path_name):
                removed += 1

        return {
            "managed_camera_count": len(selected_ids),
            "media_mtx_paths_expected": len(register_payload),
            "media_mtx_paths_created": register_stats.get("registered", 0),
            "media_mtx_paths_removed": removed,
            "media_mtx_registration_failures": register_stats.get("failed", 0),
        }

    async def _reconcile_selected_camera(self, camera_id: UUID) -> None:
        await self._reconcile_selected_cameras([camera_id])

    async def _reconcile_selected_cameras(self, camera_ids: list[UUID]) -> None:
        if not camera_ids:
            return

        result = await self.db.execute(
            select(VMSCamera).where(
                VMSCamera.id.in_(camera_ids),
                VMSCamera.is_selected.is_(True),
                VMSCamera.status != "inactive",
                VMSCamera.stream_url.isnot(None),
            )
        )
        cameras = result.scalars().all()
        if not cameras:
            return

        payload = [{"id": str(cam.id), "stream_url": cam.stream_url} for cam in cameras if cam.stream_url]
        if not payload:
            return
        await get_mediamtx_manager().register_cameras(payload)

    async def _remove_camera_path(self, camera_id: UUID) -> None:
        await self._remove_camera_paths([camera_id])

    async def _remove_camera_paths(self, camera_ids: list[UUID]) -> None:
        if not camera_ids:
            return
        await get_mediamtx_manager().unregister_cameras([str(cid) for cid in camera_ids])
    
    async def get_camera_by_provider_id(
        self, 
        provider: str, 
        provider_camera_id: str
    ) -> Optional[VMSCamera]:
        """Get camera by provider and provider's camera ID."""
        result = await self.db.execute(
            select(VMSCamera).where(
                VMSCamera.provider == provider,
                VMSCamera.provider_camera_id == provider_camera_id
            )
        )
        return result.scalar_one_or_none()
    
    async def create_camera(self, data: CameraCreate) -> CameraResponse:
        """Create a new camera."""
        camera = VMSCamera(**data.model_dump())
        self.db.add(camera)
        await self.db.commit()
        await self.db.refresh(camera)
        return CameraResponse.model_validate(camera)
    
    async def update_camera(self, camera_id: UUID, data: CameraUpdate) -> Optional[CameraResponse]:
        """Update an existing camera."""
        result = await self.db.execute(
            select(VMSCamera).where(VMSCamera.id == camera_id)
        )
        camera = result.scalar_one_or_none()
        
        if not camera:
            return None
        
        update_data = data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(camera, field, value)
        
        camera.updated_at = datetime.now(timezone.utc)
        await self.db.commit()
        await self.db.refresh(camera)
        return CameraResponse.model_validate(camera)
    
    async def update_camera_status(
        self, 
        camera_id: UUID, 
        status: str,
        is_recording: Optional[bool] = None
    ) -> bool:
        """Update camera status (for real-time updates)."""
        result = await self.db.execute(
            select(VMSCamera).where(VMSCamera.id == camera_id)
        )
        camera = result.scalar_one_or_none()
        
        if not camera:
            return False
        
        camera.status = status
        camera.last_seen = datetime.now(timezone.utc)
        if is_recording is not None:
            camera.is_recording = is_recording
        
        await self.db.commit()
        return True
    
    async def delete_camera(self, camera_id: UUID) -> bool:
        """Delete a camera."""
        result = await self.db.execute(
            select(VMSCamera).where(VMSCamera.id == camera_id)
        )
        camera = result.scalar_one_or_none()
        
        if not camera:
            return False
        
        await self.db.delete(camera)
        await self.db.commit()
        return True
    
    # ─── Provider Sync ────────────────────────────────────────────────────────
    
    async def sync_from_provider(
        self,
        provider_name: str,
        provider_cameras: list[dict],
    ) -> dict:
        """
        Sync cameras from a VMS provider to the database.

        Performs:
            - Insert new cameras
            - Update changed cameras
            - Mark removed cameras as inactive

        Returns sync statistics.
        """
        stats = {"created": 0, "updated": 0, "inactive": 0, "failed": 0}

        # Build a set of provider IDs for deactivation check
        provider_ids: set[str] = set()

        for cam_data in provider_cameras:
            provider_id = str(cam_data.get("id") or cam_data.get("provider_camera_id") or "")
            if not provider_id:
                stats["failed"] += 1
                continue

            provider_ids.add(provider_id)

            try:
                # Check if camera exists
                existing = await self.get_camera_by_provider_id(provider_name, provider_id)

                # Handle group
                group_id = None
                group_name = cam_data.get("group_name")
                if group_name:
                    group = await self.get_or_create_group(
                        name=group_name,
                        location=cam_data.get("location"),
                    )
                    group_id = group.id

                if existing:
                    # Update existing camera
                    existing.name = cam_data.get("name", existing.name)
                    existing.status = cam_data.get("status", existing.status)
                    existing.is_recording = cam_data.get("recording", existing.is_recording)
                    existing.is_ptz = cam_data.get("ptz_capable", existing.is_ptz)
                    existing.stream_url = cam_data.get("stream_url") or existing.stream_url
                    existing.resolution = cam_data.get("resolution", existing.resolution)
                    existing.codec = cam_data.get("codec", existing.codec)
                    existing.lat = cam_data.get("lat", existing.lat)
                    existing.lon = cam_data.get("lon", existing.lon)
                    existing.location = cam_data.get("location", existing.location)
                    existing.is_connected = cam_data.get("is_connected", existing.is_connected)
                    existing.group_id = group_id or existing.group_id
                    existing.last_seen = datetime.now(timezone.utc)
                    existing.extra_data = cam_data
                    stats["updated"] += 1
                else:
                    # Create new camera
                    new_camera = VMSCamera(
                        provider=provider_name,
                        provider_camera_id=provider_id,
                        name=cam_data.get("name", f"Camera {provider_id}"),
                        group_id=group_id,
                        location=cam_data.get("location"),
                        is_ptz=cam_data.get("ptz_capable", False),
                        is_recording=cam_data.get("recording", False),
                        status=cam_data.get("status", "unknown"),
                        stream_url=cam_data.get("stream_url"),
                        resolution=cam_data.get("resolution"),
                        codec=cam_data.get("codec"),
                        lat=cam_data.get("lat"),
                        lon=cam_data.get("lon"),
                        is_connected=cam_data.get("is_connected"),
                        extra_data=cam_data,
                        last_seen=datetime.now(timezone.utc),
                    )
                    self.db.add(new_camera)
                    stats["created"] += 1
            except Exception as exc:
                logger.warning("Failed to sync camera %s: %s", provider_id, exc)
                stats["failed"] += 1

        # Deactivate cameras no longer reported by the provider
        if provider_ids:
            result = await self.db.execute(
                select(VMSCamera).where(
                    VMSCamera.provider == provider_name,
                    VMSCamera.provider_camera_id.notin_(provider_ids),
                    VMSCamera.status != "inactive",
                )
            )
            removed_cameras = result.scalars().all()
            for cam in removed_cameras:
                cam.status = "inactive"
                cam.is_connected = False
                stats["inactive"] += 1

        await self.db.commit()
        logger.info(
            "Camera sync complete: provider=%s created=%d updated=%d inactive=%d failed=%d",
            provider_name, stats["created"], stats["updated"],
            stats["inactive"], stats["failed"],
        )
        return stats
    
    # ─── Statistics ───────────────────────────────────────────────────────────
    
    async def get_camera_stats(self) -> dict:
        """Get camera statistics for dashboard."""
        # Total cameras
        total_result = await self.db.execute(select(func.count(VMSCamera.id)))
        total = total_result.scalar() or 0
        
        # Online cameras
        online_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(VMSCamera.status == "online")
        )
        online = online_result.scalar() or 0
        
        # Recording cameras
        recording_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(VMSCamera.is_recording == True)
        )
        recording = recording_result.scalar() or 0
        
        # PTZ cameras
        ptz_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(VMSCamera.is_ptz == True)
        )
        ptz = ptz_result.scalar() or 0

        managed_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(VMSCamera.is_selected.is_(True))
        )
        managed = managed_result.scalar() or 0
        
        return {
            "total_cameras": total,
            "cameras_online": online,
            "cameras_offline": total - online,
            "recording_active": recording,
            "ptz_cameras": ptz,
            "managed_cameras": managed,
        }
