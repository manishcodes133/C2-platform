"""
Camera Service
==============
Business logic for camera operations.
Bridges providers with database persistence.
"""

import json
import logging
from datetime import datetime, timezone
from sqlite3 import IntegrityError
from typing import Optional
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Asset, VMSCamera, VMSCameraGroup, VMSConfiguration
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

        # Determine scope_key for Redis lookup
        scope_key = str(config_id) if config_id else None
        
        # If no config_id but provider is provided, look up the default config for that provider
        if not scope_key and provider:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == provider.lower(),
                        VMSConfiguration.is_default.is_(True),
                        VMSConfiguration.is_enabled.is_(True),
                    )
                )
                config = result.scalar_one_or_none()
                if config:
                    scope_key = str(config.id)
                    logger.debug("Resolved provider '%s' to config_id: %s", provider, scope_key)
                else:
                    logger.debug("No default config found for provider: %s", provider)
                    scope_key = provider  # Fallback to provider name
            except Exception as exc:
                logger.warning("Failed to resolve provider to config_id: %s", exc)
                scope_key = provider  # Fallback to provider name
        
        # Final fallback
        if not scope_key:
            scope_key = "default"
        cameras = await self._get_catalog_from_redis(scope_key)

        if cameras is None:
            # Redis unavailable, return empty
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
            prov_name = provider.lower() if provider else (cameras[0].get("provider", "").lower() if cameras else "")
            if not prov_name and config_id:
                cfg_result = await self.db.execute(select(VMSConfiguration).where(VMSConfiguration.id == config_id))
                cfg = cfg_result.scalar_one_or_none()
                if cfg:
                    prov_name = cfg.provider.lower()

            db_filter = []
            if prov_name:
                db_filter.append(VMSCamera.provider == prov_name)

            query = select(VMSCamera).where(*db_filter) if db_filter else select(VMSCamera)
            result = await self.db.execute(query)
            # Not filtered by is_selected: a deselected camera can still carry an
            # admin-saved location (via "Edit Location"), and the catalog needs
            # both its selection state and its location regardless of that state.
            managed_map = {cam.provider_camera_id: cam for cam in result.scalars().all()}
        except Exception as exc:
            logger.warning("Failed to load managed cameras for catalog enrichment: %s", exc)

        # Enrich ALL cameras in catalog with DB selection state, database UUID,
        # and — when the admin has saved one via "Edit Location" — the DB
        # location, which overrides the (often unset/0,0) provider-reported one
        # cached in Redis from the last "Sync Cameras".
        for cam in cameras:
            prov_cam_id = str(cam.get("provider_camera_id") or cam.get("id") or "")
            db_cam = managed_map.get(prov_cam_id)
            if db_cam:
                cam["is_selected"] = db_cam.is_selected
                cam["id"] = str(db_cam.id)  # Overwrite with DB UUID so deselect calls work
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
        provider_filter = [VMSCamera.provider == provider] if provider else []
        managed_count_result = await self.db.execute(
            select(func.count(VMSCamera.id)).where(
                *provider_filter,
                VMSCamera.is_selected.is_(True),
            )
        )
        managed_cameras = int(managed_count_result.scalar() or 0)

        # 2. Get provider cameras count
        provider_cameras = 0
        scope_key = None

        if config_id:
            scope_key = str(config_id)
        elif provider:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).where(
                        VMSConfiguration.provider == provider.lower(),
                        VMSConfiguration.is_enabled.is_(True),
                    ).order_by(VMSConfiguration.is_default.desc())
                )
                config = result.scalars().first()
                if config:
                    scope_key = str(config.id)
                else:
                    scope_key = provider
            except Exception:
                scope_key = provider

        if scope_key:
            catalog = await self._get_catalog_from_redis(scope_key)
            if catalog is not None:
                provider_cameras = len(catalog)
        elif not provider:
            try:
                result = await self.db.execute(
                    select(VMSConfiguration).where(VMSConfiguration.is_enabled.is_(True))
                )
                configs = result.scalars().all()
                for cfg in configs:
                    catalog = await self._get_catalog_from_redis(str(cfg.id))
                    if catalog is not None:
                        provider_cameras += len(catalog)
            except Exception:
                pass
        
        # Fallback to DB total if catalog is empty / Redis unavailable
        if provider_cameras == 0:
            provider_count_result = await self.db.execute(
                select(func.count(VMSCamera.id)).where(*provider_filter)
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

        Args:
            config_id: VMS Configuration ID (scopes catalog lookup)
            provider_camera_id: Camera ID from provider
            camera_data: Optional cached camera data from catalog

        Returns:
            CameraWithGroup if created/already selected, None if validation fails

        Raises:
            ValueError: If config not found or provider mismatch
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
                raise ValueError(
                    f"Configuration not found: {config_id}"
                )

            provider_name = config.provider

            # =========================================================
            # 2. Check if camera already exists in DB
            # =========================================================
            existing = await self.get_camera_by_provider_id(
                provider_name,
                provider_camera_id,
            )

            if existing:
                # -----------------------------------------------------
                # Existing camera does not have an Asset
                # Create one and link it
                # -----------------------------------------------------
                if existing.asset_id is None:

                    asset = Asset(
                        name=existing.name
                        or f"Camera {provider_camera_id}",
                        type="CAMERA",
                        status="ACTIVE",
                    )

                    self.db.add(asset)

                    # Generate asset.id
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

                existing.updated_at = datetime.now(timezone.utc)

                await self.db.commit()
                await self.db.refresh(existing)

                logger.info(
                    "Camera marked selected: %s/%s",
                    provider_name,
                    provider_camera_id,
                )

                # -----------------------------------------------------
                # Register/reconcile MediaMTX
                # -----------------------------------------------------
                await self._reconcile_selected_camera(
                    existing.id
                )

                return await self.get_camera(existing.id)

            # =========================================================
            # 3. Camera not in DB
            #    Fetch from Redis catalog scoped by config_id
            # =========================================================
            if camera_data is None:

                scope_key = str(config_id)

                catalog = await self._get_catalog_from_redis(
                    scope_key
                )

                if not catalog:
                    logger.warning(
                        "Catalog not found in Redis: %s",
                        scope_key,
                    )
                    return None

                # Find camera in catalog
                camera_data = next(
                    (
                        c
                        for c in catalog
                        if str(
                            c.get("id")
                            or c.get("provider_camera_id")
                        ) == provider_camera_id
                    ),
                    None,
                )

                if not camera_data:
                    raise ValueError(
                        f"Camera not found in catalog: "
                        f"{provider_camera_id}"
                    )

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

            # IMPORTANT:
            # This causes SQLAlchemy to INSERT the Asset and generate
            # asset.id before we create VMSCamera.
            await self.db.flush()

            # =========================================================
            # 6. Create VMSCamera linked to Asset
            # =========================================================
            new_camera = VMSCamera(
                asset_id=asset.id,

                provider=provider_name,
                provider_camera_id=provider_camera_id,

                name=camera_name,

                group_id=group_id,

                location=camera_data.get("location"),

                is_ptz=camera_data.get(
                    "ptz_capable",
                    False,
                ),

                is_recording=camera_data.get(
                    "recording",
                    False,
                ),

                has_audio=camera_data.get(
                    "has_audio",
                    False,
                ),

                status=camera_data.get(
                    "status",
                    "unknown",
                ),

                is_selected=True,

                stream_url=camera_data.get(
                    "stream_url"
                ),

                stream_url_secondary=camera_data.get(
                    "stream_url_secondary"
                ),

                resolution=camera_data.get(
                    "resolution"
                ),

                codec=camera_data.get(
                    "codec"
                ),

                fps=camera_data.get(
                    "fps"
                ),

                lat=camera_data.get(
                    "lat"
                ),

                lon=camera_data.get(
                    "lon"
                ),

                is_connected=camera_data.get(
                    "is_connected",
                    False,
                ),

                extra_data=camera_data,

                last_seen=datetime.now(
                    timezone.utc
                ),
            )

            self.db.add(new_camera)

            # =========================================================
            # 7. Commit Asset + VMSCamera together
            # =========================================================
            await self.db.commit()

            await self.db.refresh(new_camera)

            logger.info(
                "Camera created from catalog: "
                "%s/%s (config=%s, asset=%s)",
                provider_name,
                provider_camera_id,
                config_id,
                asset.id,
            )

            # =========================================================
            # 8. Register with MediaMTX
            # =========================================================
            await self._reconcile_selected_camera(
                new_camera.id
            )

            # =========================================================
            # 9. Return complete camera
            # =========================================================
            return await self.get_camera(
                new_camera.id
            )

        except IntegrityError:
            await self.db.rollback()

            logger.exception(
                "Database integrity error while selecting "
                "camera %s/%s",
                provider_name if "provider_name" in locals() else "unknown",
                provider_camera_id,
            )

            raise

        except Exception:
            await self.db.rollback()

            logger.exception(
                "Failed to select camera %s",
                provider_camera_id,
            )

            raise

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

        # Store catalog in Redis (scoped by config_id)
        await self._store_catalog_in_redis(config_id or provider_name, provider_cameras)
        stats["redis_stored"] = True

        # Build set of provider IDs for deactivation check
        provider_ids: set[str] = {
            str(cam.get("id") or cam.get("provider_camera_id") or "")
            for cam in provider_cameras
        }
        provider_ids.discard("")

        # Update existing selected cameras and mark removed as inactive
        try:
            result = await self.db.execute(
                select(VMSCamera).where(
                    VMSCamera.provider == provider_name,
                    VMSCamera.is_selected.is_(True),
                )
            )
            selected_cameras = result.scalars().all()

            for cam in selected_cameras:
                if cam.provider_camera_id in provider_ids:
                    # Camera still exists in provider, find updated data
                    cam_data = next(
                        (c for c in provider_cameras if str(c.get("id") or c.get("provider_camera_id")) == cam.provider_camera_id),
                        None
                    )
                    if cam_data:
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
            "Sync complete: provider=%s catalog_count=%d updated=%d inactive=%d redis_stored=%s",
            provider_name, stats["catalog_count"], stats["updated"], stats["inactive"], stats["redis_stored"],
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
