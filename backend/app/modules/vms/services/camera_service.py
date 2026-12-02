"""
Camera Service
==============
Business logic for camera operations.
Bridges providers with database persistence.
"""

import json
import logging
import uuid
from datetime import datetime, timezone
from sqlite3 import IntegrityError
from typing import Optional
from uuid import UUID

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    Alert, Asset, AssetEvent, AssetLiveStatus, AssetPosition, SopInstance, SopStepInstance,
    VMSCamera, VMSCameraGroup, VMSConfiguration,
)
from ..models import VMSCameraEvent, VMSIncidentCamera, VMSRecordingExport, VMSSnapshot
from .mediamtx_manager import get_mediamtx_manager
from .native_camera_service import is_native_provider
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
        config_id: Optional[UUID] = None,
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
        if config_id:
            query = query.where(VMSCamera.vms_config_id == config_id)
        elif provider:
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
        config_id: Optional[UUID] = None,
        page: int = 1,
        page_size: int = 50,
        search: Optional[str] = None,
        provider: Optional[str] = None,
        status: Optional[str] = None,
        is_selected: Optional[bool] = None,
    ) -> dict:
        """
        Get provider catalog from Redis with pagination and filtering.
        Falls back gracefully if Redis unavailable (returns empty).
        
        Returns:
            {
                "items": [camera_dict],
                "total": int,
                "page": int,
                "page_size": int,
            }
        """
        page = max(1, page)
        page_size = max(1, min(page_size, 500))
        offset = (page - 1) * page_size

        # Determine scope keys for Redis lookup
        scope_keys = []
        if config_id:
            scope_keys = [str(config_id)]
        elif provider:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == provider.lower(),
                    ).order_by(VMSConfiguration.created_at.asc())
                )
                configs = result.scalars().all()
                if configs:
                    scope_keys = [str(c.id) for c in configs]
                scope_keys.append(provider.lower())
            except Exception as exc:
                logger.warning("Failed to resolve provider to config_ids: %s", exc)
                scope_keys = [provider.lower()]
        else:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).order_by(VMSConfiguration.created_at.asc())
                )
                configs = result.scalars().all()
                scope_keys = [str(c.id) for c in configs]
            except Exception as exc:
                logger.warning("Failed to query configs: %s", exc)

        all_cameras = []
        for sk in scope_keys:
            cat = await self._get_catalog_from_redis(sk)
            if cat:
                all_cameras.extend(cat)

        if not all_cameras and not scope_keys:
            # Fallback
            cat = await self._get_catalog_from_redis("default")
            if cat:
                all_cameras.extend(cat)

        cameras = all_cameras

        if not cameras:
            # Redis unavailable or empty, return empty
            return {
                "items": [],
                "total": 0,
                "page": page,
                "page_size": page_size,
                "is_synchronized": False,
            }

        # Build map of selected provider_camera_id -> VMSCamera DB record
        managed_map = {}
        try:
            prov_name = provider.lower() if provider else ""
            db_filter = []
            if config_id:
                db_filter.append(
                    or_(
                        VMSCamera.vms_config_id == config_id,
                        (VMSCamera.vms_config_id.is_(None) & (VMSCamera.provider == prov_name)) if prov_name else VMSCamera.vms_config_id == config_id,
                    )
                )
            elif prov_name:
                db_filter.append(VMSCamera.provider == prov_name)

            query = select(VMSCamera).where(*db_filter) if db_filter else select(VMSCamera)
            result = await self.db.execute(query)
            for cam in result.scalars().all():
                if cam.vms_config_id:
                    managed_map[(str(cam.vms_config_id), str(cam.provider_camera_id))] = cam
                managed_map[str(cam.provider_camera_id)] = cam
        except Exception as exc:
            logger.warning("Failed to load managed cameras for catalog enrichment: %s", exc)

        # Enrich ALL cameras in catalog with DB selection state, database UUID, and location
        for cam in cameras:
            cam_cfg_id = str(cam.get("vms_config_id") or cam.get("config_id") or "")
            prov_cam_id = str(cam.get("provider_camera_id") or cam.get("id") or "")
            db_cam = None
            if cam_cfg_id:
                db_cam = managed_map.get((cam_cfg_id, prov_cam_id))
            else:
                db_cam = managed_map.get(prov_cam_id)

            if db_cam:
                cam["is_selected"] = db_cam.is_selected
                cam["id"] = str(db_cam.id)  # Overwrite with DB UUID so deselect calls work
                if db_cam.vms_config_id:
                    cam["vms_config_id"] = str(db_cam.vms_config_id)
                    cam["config_id"] = str(db_cam.vms_config_id)
                if db_cam.lat is not None and db_cam.lon is not None:
                    cam["lat"] = db_cam.lat
                    cam["lon"] = db_cam.lon
            else:
                cam["is_selected"] = False

        # Apply filters in-memory
        if search:
            term = search.strip().lower()
            cameras = [
                cam for cam in cameras
                if term in (cam.get("name") or "").lower()
                or term in (cam.get("provider_camera_id") or "").lower()
                or term in (cam.get("location") or "").lower()
            ]
        
        if status:
            cameras = [cam for cam in cameras if cam.get("status") == status]
        
        # Filter by managed/unmanaged state
        if is_selected is not None:
            if is_selected:
                cameras = [cam for cam in cameras if cam.get("is_selected") is True]
            else:
                cameras = [cam for cam in cameras if cam.get("is_selected") is False]

        total = len(cameras)
        paginated = cameras[offset : offset + page_size]

        return {
            "items": paginated,
            "total": total,
            "page": page,
            "page_size": page_size,
            "is_synchronized": True,
        }

    async def _get_catalog_from_redis(self, scope_key: str) -> Optional[list[dict]]:
        """Retrieve catalog from Redis. Returns None if unavailable."""
        try:
            import redis.asyncio as aioredis
            from app.config import settings
            
            redis_url = settings.REDIS_URL or "redis://localhost:6379/0"
            r = aioredis.from_url(redis_url, decode_responses=True, socket_timeout=2)
            
            catalog_key = f"c2:vms:catalog:{scope_key}"
            data = await r.get(catalog_key)
            await r.close()
            
            if not data:
                logger.debug("Catalog not in Redis: %s", catalog_key)
                return None
            
            try:
                payload = json.loads(data)
                cameras = payload.get("cameras", [])
                for cam in cameras:
                    if "provider_camera_id" not in cam and "id" in cam:
                        cam["provider_camera_id"] = str(cam["id"])
                    if "id" not in cam and "provider_camera_id" in cam:
                        cam["id"] = str(cam["provider_camera_id"])
                logger.debug("Retrieved %d cameras from Redis: %s", len(cameras), catalog_key)
                return cameras
            except json.JSONDecodeError:
                logger.warning("Invalid JSON in Redis catalog: %s", catalog_key)
                return None
                
        except Exception as exc:
            logger.debug("Failed to retrieve catalog from Redis: %s", exc)
            return None

    async def get_catalog_counts(self, provider: Optional[str] = None, config_id: Optional[UUID] = None) -> dict:
        # 1. Get managed counts from DB
        db_filter = []
        if config_id:
            db_filter.append(VMSCamera.vms_config_id == config_id)
        elif provider:
            db_filter.append(VMSCamera.provider == provider.lower())

        managed_count_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(
                *db_filter,
                VMSCamera.is_selected.is_(True),
            )
        )
        managed_cameras = int(managed_count_result.scalar() or 0)

        # 2. Get provider cameras count from Redis
        provider_cameras = 0
        if config_id:
            catalog = await self._get_catalog_from_redis(str(config_id))
            if catalog is not None:
                provider_cameras = len(catalog)
        elif provider:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == provider.lower(),
                    ).order_by(VMSConfiguration.created_at.asc())
                )
                configs = result.scalars().all()
                if configs:
                    for cfg in configs:
                        cat = await self._get_catalog_from_redis(str(cfg.id))
                        if cat is not None:
                            provider_cameras += len(cat)
                cat = await self._get_catalog_from_redis(provider.lower())
                if cat is not None and not configs:
                    provider_cameras += len(cat)
            except Exception:
                cat = await self._get_catalog_from_redis(provider.lower())
                if cat is not None:
                    provider_cameras += len(cat)
        else:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).order_by(VMSConfiguration.created_at.asc())
                )
                configs = result.scalars().all()
                for cfg in configs:
                    cat = await self._get_catalog_from_redis(str(cfg.id))
                    if cat is not None:
                        provider_cameras += len(cat)
            except Exception:
                pass
        
        # Fallback to DB total if catalog is empty / Redis unavailable
        if provider_cameras == 0:
            provider_count_result = await self.db.execute(
                select(func.count(VMSCamera.id)).where(*db_filter)
            )
            provider_cameras = int(provider_count_result.scalar() or 0)

        return {
            "provider_cameras": provider_cameras,
            "managed_cameras": managed_cameras,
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

    # async def select_from_catalog(
    #     self,
    #     config_id: UUID,
    #     provider_camera_id: str,
    #     camera_data: Optional[dict] = None,
    # ) -> Optional[CameraWithGroup]:
    #     """
    #     Select a camera from Redis catalog and create managed DB row.
        
    #     Args:
    #         config_id: VMS Configuration ID (scopes catalog lookup)
    #         provider_camera_id: Camera ID from provider
    #         camera_data: Optional cached camera data from catalog
        
    #     Returns:
    #         CameraWithGroup if created/already selected, None if validation fails
        
    #     Raises:
    #         ValueError: If config not found or provider mismatch
    #     """
    #     # Validate configuration exists and get provider
    #     config_result = await self.db.execute(
    #         select(VMSConfiguration).where(VMSConfiguration.id == config_id)
    #     )
    #     config = config_result.scalar_one_or_none()
    #     if not config:
    #         raise ValueError(f"Configuration not found: {config_id}")
        
    #     provider_name = config.provider
        
    #     # Check if camera already in DB
    #     existing = await self.get_camera_by_provider_id(provider_name, provider_camera_id)
    #     if existing:
    #         # Already exists, mark selected if not already
    #         if not existing.is_selected:
    #             existing.is_selected = True
    #             existing.updated_at = datetime.now(timezone.utc)
    #             await self.db.commit()
    #             logger.info("Camera marked selected: %s/%s", provider_name, provider_camera_id)
    #         # Register/reconcile MediaMTX
    #         await self._reconcile_selected_camera(existing.id)
    #         return await self.get_camera(existing.id)
        
    #     # Camera not in DB, fetch from Redis catalog (scoped by config_id)
    #     if camera_data is None:
    #         scope_key = str(config_id)
    #         catalog = await self._get_catalog_from_redis(scope_key)
    #         if not catalog:
    #             logger.warning("Catalog not found in Redis: %s", scope_key)
    #             return None
            
    #         # Find camera in catalog
    #         camera_data = next(
    #             (c for c in catalog if str(c.get("id") or c.get("provider_camera_id")) == provider_camera_id),
    #             None
    #         )
    #         if not camera_data:
    #             raise ValueError(f"Camera not found in catalog: {provider_camera_id}")
        
    #     # Create managed camera in DB
    #     group_id = None
    #     group_name = camera_data.get("group_name")
    #     if group_name:
    #         group = await self.get_or_create_group(
    #             name=group_name,
    #             location=camera_data.get("location"),
    #         )
    #         group_id = group.id
        
    #     new_camera = VMSCamera(
    #         provider=provider_name,
    #         provider_camera_id=provider_camera_id,
    #         name=camera_data.get("name", f"Camera {provider_camera_id}"),
    #         group_id=group_id,
    #         location=camera_data.get("location"),
    #         is_ptz=camera_data.get("ptz_capable", False),
    #         is_recording=camera_data.get("recording", False),
    #         status=camera_data.get("status", "unknown"),
    #         stream_url=camera_data.get("stream_url"),
    #         resolution=camera_data.get("resolution"),
    #         codec=camera_data.get("codec"),
    #         lat=camera_data.get("lat"),
    #         lon=camera_data.get("lon"),
    #         is_connected=camera_data.get("is_connected", False),
    #         is_selected=True,
    #         extra_data=camera_data,
    #         last_seen=datetime.now(timezone.utc),
    #     )
    #     self.db.add(new_camera)
    #     await self.db.commit()
        
    #     logger.info("Camera created from catalog: %s/%s (config=%s)", provider_name, provider_camera_id, config_id)
        
    #     # Register with MediaMTX
    #     await self._reconcile_selected_camera(new_camera.id)
        
    #     return await self.get_camera(new_camera.id)


    async def select_from_catalog(
        self,
        config_id: UUID,
        provider_camera_id: str,
        camera_data: Optional[dict] = None,
    ) -> Optional[CameraWithGroup]:
        """
        Select a camera from Redis catalog and create managed DB row.

        Guarantees:
        1. Camera is linked to exact VMS configuration via vms_config_id.
        2. Corresponding Asset record is created/linked.
        3. Selecting an already-selected camera is idempotent and does NOT duplicate records.
        4. Multiple configurations of the same provider type with identical provider_camera_id
           do not collide.

        Args:
            config_id: VMS Configuration ID (scopes catalog lookup)
            provider_camera_id: Camera ID from provider
            camera_data: Optional cached camera data from catalog

        Returns:
            CameraWithGroup if created/already selected, None if validation fails

        Raises:
            ValueError: If config not found or camera not found in catalog
        """
        try:
            # =========================================================
            # 1. Validate configuration exists and get provider
            # =========================================================
            config_result = await self.db.execute(
                select(VMSConfiguration).where(
                    VMSConfiguration.id == config_id
                )
            )
            config = config_result.scalar_one_or_none()
            if not config:
                raise ValueError(f"Configuration not found: {config_id}")

            provider_name = config.provider

            # =========================================================
            # 2. Check if camera already exists in DB for this config
            # =========================================================
            existing = await self.get_camera_by_config_and_provider_id(
                config_id=config_id,
                provider_camera_id=provider_camera_id,
            )

            # Fallback for legacy unlinked records (vms_config_id is NULL)
            if not existing:
                res_legacy = await self.db.execute(
                    select(VMSCamera).where(
                        VMSCamera.provider == provider_name,
                        VMSCamera.provider_camera_id == provider_camera_id,
                        VMSCamera.vms_config_id.is_(None),
                    )
                )
                legacy_check = res_legacy.scalars().first()
                if legacy_check:
                    existing = legacy_check
                    existing.vms_config_id = config.id

            if existing:
                # -----------------------------------------------------
                # Ensure Asset is created and linked
                # -----------------------------------------------------
                if existing.asset_id is None:
                    asset = Asset(
                        name=existing.name or f"Camera {provider_camera_id}",
                        type="CAMERA",
                        status="ACTIVE",
                    )
                    self.db.add(asset)
                    await self.db.flush()
                    existing.asset_id = asset.id
                    logger.info(
                        "Created Asset %s for existing camera %s/%s",
                        asset.id,
                        provider_name,
                        provider_camera_id,
                    )

                # -----------------------------------------------------
                # Mark camera selected
                # -----------------------------------------------------
                if not existing.is_selected:
                    existing.is_selected = True

                if existing.vms_config_id is None:
                    existing.vms_config_id = config.id

                existing.updated_at = datetime.now(timezone.utc)
                await self.db.commit()
                await self.db.refresh(existing)

                logger.info(
                    "Camera marked selected: %s/%s (config=%s)",
                    provider_name,
                    provider_camera_id,
                    config_id,
                )

                # -----------------------------------------------------
                # Register/reconcile MediaMTX
                # -----------------------------------------------------
                await self._reconcile_selected_camera(existing.id)
                return await self.get_camera(existing.id)

            # =========================================================
            # 3. Camera not in DB
            #    Fetch from Redis catalog scoped by config_id
            # =========================================================
            if camera_data is None:
                scope_key = str(config_id)
                catalog = await self._get_catalog_from_redis(scope_key)
                if not catalog:
                    logger.warning("Catalog not found in Redis: %s", scope_key)
                    return None

                # Find camera in catalog
                camera_data = next(
                    (
                        c
                        for c in catalog
                        if str(c.get("id") or c.get("provider_camera_id")) == provider_camera_id
                    ),
                    None,
                )

                if not camera_data:
                    raise ValueError(f"Camera not found in catalog: {provider_camera_id}")

            # =========================================================
            # 4. Create / get camera group
            # =========================================================
            group_id = None
            group_name = camera_data.get("group_name")
            if group_name:
                group = await self.get_or_create_group(
                    name=group_name,
                    location=camera_data.get("location"),
                )
                group_id = group.id

            # =========================================================
            # 5. Create Asset FIRST
            # =========================================================
            camera_name = (
                camera_data.get("name")
                or f"Camera {provider_camera_id}"
            )

            asset = Asset(
                name=camera_name,
                type="CAMERA",
                status="ACTIVE",
            )
            self.db.add(asset)
            await self.db.flush()

            # =========================================================
            # 6. Create VMSCamera linked to Asset and VMSConfiguration
            # =========================================================
            new_camera = VMSCamera(
                id=uuid.uuid4(),
                asset_id=asset.id,
                vms_config_id=config.id,
                provider=provider_name,
                provider_camera_id=provider_camera_id,
                name=camera_name,
                group_id=group_id,
                location=camera_data.get("location"),
                is_ptz=camera_data.get("ptz_capable", False),
                is_recording=camera_data.get("recording", False),
                has_audio=camera_data.get("has_audio", False),
                status=camera_data.get("status", "unknown"),
                is_selected=True,
                stream_url=camera_data.get("stream_url"),
                stream_url_secondary=camera_data.get("stream_url_secondary"),
                resolution=camera_data.get("resolution"),
                codec=camera_data.get("codec"),
                fps=camera_data.get("fps"),
                lat=camera_data.get("lat"),
                lon=camera_data.get("lon"),
                is_connected=camera_data.get("is_connected", False),
                extra_data=camera_data,
                last_seen=datetime.now(timezone.utc),
            )
            self.db.add(new_camera)

            # =========================================================
            # 7. Commit Asset + VMSCamera together
            # =========================================================
            await self.db.commit()
            await self.db.refresh(new_camera)

            logger.info(
                "Camera created from catalog: %s/%s (config=%s, asset=%s)",
                provider_name,
                provider_camera_id,
                config_id,
                asset.id,
            )

            # =========================================================
            # 8. Register with MediaMTX
            # =========================================================
            await self._reconcile_selected_camera(new_camera.id)

            # =========================================================
            # 9. Return complete camera
            # =========================================================
            return await self.get_camera(new_camera.id)

        except IntegrityError:
            await self.db.rollback()
            logger.exception(
                "Database integrity error while selecting camera %s/%s",
                provider_name if "provider_name" in locals() else "unknown",
                provider_camera_id,
            )
            raise

        except Exception:
            await self.db.rollback()
            logger.exception("Failed to select camera %s", provider_camera_id)
            raise

    async def reconcile_mediamtx(
        self,
        config_id: Optional[UUID] = None,
        provider: Optional[str] = None,
    ) -> dict:
        """Converge MediaMTX paths to the current DB managed-camera state."""
        from .mediamtx_manager import sanitize_stream_url

        filters = []
        if config_id is not None:
            filters.append(VMSCamera.vms_config_id == config_id)
        elif provider is not None:
            filters.append(VMSCamera.provider == provider)

        selected_result = await self.db.execute(
            select(VMSCamera)
            .options(selectinload(VMSCamera.vms_config))
            .where(
                *filters,
                VMSCamera.is_selected.is_(True),
            )
        )
        selected_cameras = selected_result.scalars().all()

        logger.info(
            "reconcile_mediamtx: found %d selected cameras (config_id=%s, provider=%s): %s",
            len(selected_cameras),
            config_id,
            provider,
            [
                {
                    "id": str(cam.id),
                    "name": cam.name,
                    "provider": cam.provider,
                    "provider_camera_id": cam.provider_camera_id,
                    "vms_config_id": str(cam.vms_config_id) if cam.vms_config_id else None,
                    "status": cam.status,
                    "has_stream_url": bool(cam.stream_url),
                }
                for cam in selected_cameras
            ],
        )

        register_payload = []
        native_cameras = []
        db_dirty = False
        for cam in selected_cameras:
            if is_native_provider(cam.provider):
                # Native cameras never go through register_cameras (it patches
                # existing paths); they are only added when absent, below.
                native_cameras.append(cam)
                continue
            stream_url = cam.stream_url
            cfg = cam.vms_config
            if not cfg and cam.vms_config_id:
                cfg_res = await self.db.execute(select(VMSConfiguration).where(VMSConfiguration.id == cam.vms_config_id))
                cfg = cfg_res.scalar_one_or_none()
            if not cfg and cam.provider:
                cfg_res = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == cam.provider.lower(),
                        VMSConfiguration.is_enabled.is_(True),
                    ).order_by(VMSConfiguration.created_at.asc())
                )
                cfg = cfg_res.scalars().first()

            if not stream_url and cam.provider == "i2v" and cfg:
                rtsp_port = getattr(cfg, "rtsp_port", None) or 8801
                rtsp_host = getattr(cfg, "rtsp_host", None) or cfg.host
                stream_url = f"rtsp://{rtsp_host}:{rtsp_port}/{cam.provider_camera_id}"
                cam.stream_url = stream_url
                db_dirty = True

            logger.info(
                "reconcile_mediamtx: camera stream resolved: id=%s name=%s provider=%s/%s stream_url=%s",
                cam.id,
                cam.name,
                cam.provider,
                cam.provider_camera_id,
                sanitize_stream_url(stream_url),
            )

            if not stream_url:
                logger.warning(
                    "reconcile_mediamtx: skipping camera %s (%s) - no stream URL available",
                    cam.id,
                    cam.name,
                )
                continue

            item = {
                "id": str(cam.id),
                "provider": cam.provider,
                "provider_camera_id": cam.provider_camera_id,
                "stream_url": stream_url,
            }
            if cfg:
                if cfg.username:
                    item["username"] = cfg.username
                if cfg.encrypted_password:
                    try:
                        from app.core.encryption import decrypt_password
                        item["password"] = decrypt_password(cfg.encrypted_password)
                    except Exception as exc:
                        logger.warning("Failed to decrypt password for config %s: %s", cfg.id, exc)
            if cam.extra_data:
                if "resource_username" in cam.extra_data and "username" not in item:
                    item["username"] = cam.extra_data["resource_username"]
                if "resource_password" in cam.extra_data and "password" not in item:
                    item["password"] = cam.extra_data["resource_password"]
            register_payload.append(item)

        if db_dirty:
            try:
                await self.db.commit()
            except Exception as exc:
                logger.warning("Failed to commit resolved stream_urls: %s", exc)

        mediamtx = get_mediamtx_manager()
        register_stats = await mediamtx.register_cameras(register_payload)
        await self._ensure_native_paths(native_cameras)

        # Track valid active keys
        selected_ids = {str(cam.id) for cam in selected_cameras}
        selected_provider_ids = {str(cam.provider_camera_id) for cam in selected_cameras if cam.provider_camera_id}
        valid_camera_keys = selected_ids | selected_provider_ids

        all_ids_result = await self.db.execute(
            select(VMSCamera.id, VMSCamera.provider_camera_id).where(*filters)
        )
        scoped_rows = all_ids_result.all()
        scoped_keys = {str(r[0]) for r in scoped_rows} | {str(r[1]) for r in scoped_rows if r[1]}
        stale_keys = scoped_keys - valid_camera_keys

        existing_paths = await mediamtx.list_paths()
        stale_paths = []
        for path in existing_paths:
            if not path.name.startswith("camera_"):
                continue
            path_camera_id = path.name.replace("camera_", "", 1)
            if filters:
                if path_camera_id in stale_keys:
                    stale_paths.append(path.name)
            else:
                if path_camera_id not in valid_camera_keys:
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

        from .mediamtx_manager import sanitize_stream_url

        result = await self.db.execute(
            select(VMSCamera)
            .options(selectinload(VMSCamera.vms_config))
            .where(
                VMSCamera.id.in_(camera_ids),
                VMSCamera.is_selected.is_(True),
            )
        )
        cameras = result.scalars().all()
        if not cameras:
            return

        payload = []
        native_cameras = []
        db_dirty = False
        for cam in cameras:
            if is_native_provider(cam.provider):
                native_cameras.append(cam)
                continue
            stream_url = cam.stream_url
            cfg = cam.vms_config
            if not cfg and cam.vms_config_id:
                cfg_res = await self.db.execute(select(VMSConfiguration).where(VMSConfiguration.id == cam.vms_config_id))
                cfg = cfg_res.scalar_one_or_none()
            if not cfg and cam.provider:
                cfg_res = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == cam.provider.lower(),
                        VMSConfiguration.is_enabled.is_(True),
                    ).order_by(VMSConfiguration.created_at.asc())
                )
                cfg = cfg_res.scalars().first()

            if not stream_url and cam.provider == "i2v" and cfg:
                rtsp_port = getattr(cfg, "rtsp_port", None) or 8801
                rtsp_host = getattr(cfg, "rtsp_host", None) or cfg.host
                stream_url = f"rtsp://{rtsp_host}:{rtsp_port}/{cam.provider_camera_id}"
                cam.stream_url = stream_url
                db_dirty = True

            logger.info(
                "_reconcile_selected_cameras: camera stream resolved: id=%s name=%s provider=%s/%s stream_url=%s",
                cam.id,
                cam.name,
                cam.provider,
                cam.provider_camera_id,
                sanitize_stream_url(stream_url),
            )

            if not stream_url:
                continue

            item = {
                "id": str(cam.id),
                "provider": cam.provider,
                "provider_camera_id": cam.provider_camera_id,
                "stream_url": stream_url,
            }
            if cfg:
                if cfg.username:
                    item["username"] = cfg.username
                if cfg.encrypted_password:
                    try:
                        from app.core.encryption import decrypt_password
                        item["password"] = decrypt_password(cfg.encrypted_password)
                    except Exception as exc:
                        logger.warning("Failed to decrypt password for config %s: %s", cfg.id, exc)
            if cam.extra_data:
                if "resource_username" in cam.extra_data and "username" not in item:
                    item["username"] = cam.extra_data["resource_username"]
                if "resource_password" in cam.extra_data and "password" not in item:
                    item["password"] = cam.extra_data["resource_password"]
            payload.append(item)

        if db_dirty:
            try:
                await self.db.commit()
            except Exception as exc:
                logger.warning("Failed to commit resolved stream_urls: %s", exc)

        await self._ensure_native_paths(native_cameras)
        if not payload:
            return
        await get_mediamtx_manager().register_cameras(payload)

    async def _ensure_native_paths(self, cameras: list[VMSCamera]) -> None:
        """Add missing native camera paths. Never patches or removes (see NativeCameraService)."""
        if not cameras:
            return
        from .native_camera_service import NativeCameraService

        native = NativeCameraService(self.db)
        for cam in cameras:
            try:
                await native.ensure_path(cam)
            except Exception:  # noqa: BLE001 - one camera must not break the reconcile
                logger.warning("Native camera path check failed for camera %s", cam.id, exc_info=True)

    async def _remove_camera_path(self, camera_id: UUID) -> None:
        await self._remove_camera_paths([camera_id])

    async def _remove_camera_paths(self, camera_ids: list[UUID]) -> None:
        if not camera_ids:
            return
        await get_mediamtx_manager().unregister_cameras([str(cid) for cid in camera_ids])
    
    async def get_camera_by_provider_id(
        self, 
        provider: str, 
        provider_camera_id: str,
        config_id: Optional[UUID] = None,
    ) -> Optional[VMSCamera]:
        """Get camera by provider and provider's camera ID, optionally scoped by config_id."""
        filters = [VMSCamera.provider_camera_id == provider_camera_id]
        if config_id is not None:
            filters.append(VMSCamera.vms_config_id == config_id)
        else:
            filters.append(VMSCamera.provider == provider)
        result = await self.db.execute(select(VMSCamera).where(*filters))
        return result.scalars().first()

    async def get_camera_by_config_and_provider_id(
        self,
        config_id: UUID,
        provider_camera_id: str,
    ) -> Optional[VMSCamera]:
        """Look up camera by exact VMS configuration UUID and provider camera ID."""
        result = await self.db.execute(
            select(VMSCamera).where(
                VMSCamera.vms_config_id == config_id,
                VMSCamera.provider_camera_id == provider_camera_id,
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
    
    # ─── Managed Cameras (DB) / Hard Delete ───────────────────────────────────

    async def list_managed_cameras(
        self,
        provider_id: Optional[str] = None,
        include_deselected: bool = False,
    ) -> list[dict]:
        """
        List cameras persisted in the database with their event (alert) count.
        Reads the DB only — never calls the provider, so it works while the
        provider is offline.
        """
        event_count = func.count(VMSCameraEvent.id).label("event_count")
        query = (
            select(
                VMSCamera.id,
                VMSCamera.name,
                VMSCamera.provider_camera_id,
                VMSCamera.provider,
                VMSCamera.asset_id,
                VMSCamera.is_selected,
                VMSCamera.location,
                VMSCamera.created_at,
                VMSCamera.vms_config_id,
                VMSCamera.lat,
                VMSCamera.lon,
                VMSCamera.status,
                event_count,
            )
            .outerjoin(VMSCameraEvent, VMSCameraEvent.camera_id == VMSCamera.id)
            .group_by(VMSCamera.id)
            .order_by(VMSCamera.name)
        )
        if provider_id:
            query = query.where(VMSCamera.provider == provider_id)
        if not include_deselected:
            query = query.where(VMSCamera.is_selected.is_(True))

        result = await self.db.execute(query)
        return [
            {
                "id": row.id,
                "name": row.name,
                "external_id": row.provider_camera_id,
                "provider": row.provider,
                "asset_id": row.asset_id,
                "is_selected": bool(row.is_selected),
                "location": row.location,
                "created_at": row.created_at,
                "vms_config_id": row.vms_config_id,
                "lat": row.lat,
                "lon": row.lon,
                "status": row.status,
                "event_count": int(row.event_count or 0),
            }
            for row in result.all()
        ]

    async def get_delete_impact(self, camera_id: UUID) -> Optional[dict]:
        """Count the records a hard delete would remove. None if the camera does not exist."""
        exists = await self.db.execute(
            select(VMSCamera.id, VMSCamera.asset_id).where(VMSCamera.id == camera_id)
        )
        camera = exists.one_or_none()
        if camera is None:
            return None

        def _count(model):
            return (
                select(func.count())
                .select_from(model)
                .where(model.camera_id == camera_id)
                .scalar_subquery()
            )

        result = await self.db.execute(
            select(
                _count(VMSCameraEvent).label("events"),
                _count(VMSSnapshot).label("snapshots"),
                _count(VMSRecordingExport).label("exports"),
                _count(VMSIncidentCamera).label("incidents"),
                select(func.count())
                .select_from(Alert)
                .where(Alert.asset_id == camera.asset_id)
                .scalar_subquery()
                .label("alerts"),
            )
        )
        row = result.one()
        return {
            "events": int(row.events or 0),
            "snapshots": int(row.snapshots or 0),
            "exports": int(row.exports or 0),
            "incidents": int(row.incidents or 0),
            "alerts": int(row.alerts or 0) if camera.asset_id is not None else 0,
        }

    async def _delete_asset_dependents(self, asset_id: UUID) -> None:
        """
        Delete rows that reference the asset WITHOUT ON DELETE CASCADE, children
        first, so the Asset delete is not blocked by FK constraints. Runs inside
        the caller's transaction (no commit here).
        """
        alert_ids = select(Alert.id).where(Alert.asset_id == asset_id)
        sop_ids = select(SopInstance.id).where(SopInstance.alert_id.in_(alert_ids))
        await self.db.execute(delete(SopStepInstance).where(SopStepInstance.sop_id.in_(sop_ids)))
        await self.db.execute(delete(SopInstance).where(SopInstance.alert_id.in_(alert_ids)))
        await self.db.execute(delete(Alert).where(Alert.asset_id == asset_id))
        await self.db.execute(delete(AssetEvent).where(AssetEvent.asset_id == asset_id))
        await self.db.execute(delete(AssetLiveStatus).where(AssetLiveStatus.asset_id == asset_id))
        await self.db.execute(delete(AssetPosition).where(AssetPosition.asset_id == asset_id))

    async def hard_delete_camera(self, camera_id: UUID, actor: Optional[str] = None) -> Optional[dict]:
        """
        Permanently delete a camera and everything attached to it.

        Deletes the linked Asset (DB cascade removes the VMSCamera and its
        events, snapshots, exports, permissions and incident links). Falls back
        to deleting the camera row alone if it has no Asset. The MediaMTX path
        is removed after commit on a best-effort basis.

        Returns the impact counts, or None if the camera does not exist.
        """
        result = await self.db.execute(
            select(VMSCamera.id, VMSCamera.name, VMSCamera.asset_id).where(VMSCamera.id == camera_id)
        )
        camera = result.one_or_none()
        if camera is None:
            return None

        impact = await self.get_delete_impact(camera_id) or {}

        try:
            if camera.asset_id is not None:
                await self._delete_asset_dependents(camera.asset_id)
                await self.db.execute(delete(Asset).where(Asset.id == camera.asset_id))
            else:
                await self.db.execute(delete(VMSCamera).where(VMSCamera.id == camera_id))
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            logger.exception("Failed to hard-delete camera %s", camera_id)
            raise

        # MediaMTX path is keyed by camera id; cleanup must never fail the delete.
        try:
            await self._remove_camera_path(camera_id)
        except Exception:
            logger.warning("Failed to remove MediaMTX path for deleted camera %s", camera_id, exc_info=True)

        logger.info(
            "Camera hard-deleted: id=%s name=%s asset=%s actor=%s impact=%s",
            camera_id, camera.name, camera.asset_id, actor, impact,
        )
        return {"camera_id": str(camera_id), "name": camera.name, **impact}

    # ─── Provider Sync ────────────────────────────────────────────────────────
    
    async def sync_from_provider(
        self,
        provider_name: str,
        provider_cameras: list[dict],
        config_id: Optional[UUID] = None,
    ) -> dict:
        """
        Sync cameras from provider to Redis catalog and optionally update existing DB cameras.
        
        Catalog (provider cameras) → Redis (scoped by config_id)
        Existing selected cameras in DB → Update only if they still exist in provider
        
        Returns sync statistics.
        """
        stats = {
            "catalog_count": len(provider_cameras),
            "updated": 0,
            "inactive": 0,
            "redis_stored": False,
        }

        # Ensure every camera item in provider_cameras is well-formed with provider_camera_id and vms_config_id
        for cam in provider_cameras:
            if config_id:
                cam["vms_config_id"] = str(config_id)
                cam["config_id"] = str(config_id)
            if "provider" not in cam or not cam["provider"]:
                cam["provider"] = provider_name
            if "provider_camera_id" not in cam and "id" in cam:
                cam["provider_camera_id"] = str(cam["id"])
            elif "id" not in cam and "provider_camera_id" in cam:
                cam["id"] = str(cam["provider_camera_id"])

        # Store catalog in Redis (scoped by config_id)
        scope_key = str(config_id) if config_id else provider_name
        await self._store_catalog_in_redis(scope_key, provider_cameras)
        stats["redis_stored"] = True

        # Build set of provider IDs for deactivation check
        provider_ids: set[str] = {
            str(cam.get("provider_camera_id") or cam.get("id") or "")
            for cam in provider_cameras
        }
        provider_ids.discard("")

        # Update existing selected cameras and mark removed as inactive
        try:
            db_filter = [VMSCamera.is_selected.is_(True)]
            if config_id:
                db_filter.append(
                    or_(
                        VMSCamera.vms_config_id == config_id,
                        (VMSCamera.vms_config_id.is_(None) & (VMSCamera.provider == provider_name)),
                    )
                )
            else:
                db_filter.append(VMSCamera.provider == provider_name)

            result = await self.db.execute(select(VMSCamera).where(*db_filter))
            selected_cameras = result.scalars().all()

            for cam in selected_cameras:
                if cam.provider_camera_id in provider_ids:
                    # Camera still exists in provider, find updated data
                    cam_data = next(
                        (c for c in provider_cameras if str(c.get("id") or c.get("provider_camera_id")) == cam.provider_camera_id),
                        None
                    )
                    if cam_data:
                        if config_id and cam.vms_config_id is None:
                            cam.vms_config_id = config_id
                        cam.status = cam_data.get("status", cam.status)
                        cam.is_recording = cam_data.get("recording", cam.is_recording)
                        cam.is_connected = cam_data.get("is_connected", cam.is_connected)
                        cam.stream_url = cam_data.get("stream_url") or cam.stream_url
                        cam.last_seen = datetime.now(timezone.utc)
                        stats["updated"] += 1
                else:
                    # Camera no longer in provider, mark inactive
                    cam.status = "inactive"
                    cam.is_connected = False
                    stats["inactive"] += 1

            await self.db.commit()
        except Exception as exc:
            logger.error("Failed to update selected cameras: %s", exc)

        logger.info(
            "Sync complete: provider=%s config=%s catalog_count=%d updated=%d inactive=%d redis_stored=%s",
            provider_name, config_id, stats["catalog_count"], stats["updated"], stats["inactive"], stats["redis_stored"],
        )
        return stats

    async def _store_catalog_in_redis(self, scope_key: str, cameras: list[dict]) -> bool:
        """Store provider catalog in Redis, scoped by config_id or provider name."""
        try:
            import redis.asyncio as aioredis
            from app.config import settings
            
            redis_url = settings.REDIS_URL or "redis://localhost:6379/0"
            r = aioredis.from_url(redis_url, decode_responses=True, socket_timeout=5)
            
            # Store catalog with scope key, auto-expire in 24 hours
            catalog_key = f"c2:vms:catalog:{scope_key}"
            catalog_data = {
                "cameras": cameras,
                "count": len(cameras),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            
            await r.setex(catalog_key, 86400, json.dumps(catalog_data))
            logger.debug("Stored %d cameras in Redis: %s", len(cameras), catalog_key)
            await r.close()
            return True
        except Exception as exc:
            logger.warning("Failed to store catalog in Redis: %s", exc)
            return False
    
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
