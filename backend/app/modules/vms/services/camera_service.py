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

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import VMSCamera, VMSCameraGroup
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
        
        query = query.order_by(VMSCamera.name)
        result = await self.db.execute(query)
        cameras = result.scalars().all()
        
        return [
            CameraWithGroup(
                **CameraResponse.model_validate(cam).model_dump(),
                group_name=cam.group.name if cam.group else None
            )
            for cam in cameras
        ]
    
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
        
        return CameraWithGroup(
            **CameraResponse.model_validate(camera).model_dump(),
            group_name=camera.group.name if camera.group else None
        )
    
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
        
        return {
            "total_cameras": total,
            "cameras_online": online,
            "cameras_offline": total - online,
            "recording_active": recording,
            "ptz_cameras": ptz,
        }
