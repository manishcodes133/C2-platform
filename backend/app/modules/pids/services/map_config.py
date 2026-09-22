"""Service for managing the Perimeter Map Configuration via Excel upload."""

from __future__ import annotations

import logging
import math
import re
from io import BytesIO
from typing import Any

import openpyxl
from fastapi import HTTPException, UploadFile, status
from sqlalchemy import delete, select, update, desc
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

# from ..models.map_config import PIDSMapPath, PIDSMapPoint, PIDSMapZone, PIDSZoneUploadMeta
# from ..schemas.map_config import MapConfigSummary, PIDSZoneUploadMetaListRead
# import uuid
from ..models.map_config import PIDSMapPath, PIDSMapPoint, PIDSMapZone, PIDSZoneUploadMeta, PIDSPendingZoneUpload
from ..schemas.map_config import (
    MapConfigSummary,
    PIDSZoneUploadMetaListRead,
    PIDSZoneSyncResult,
    PIDSPendingZoneRead,
)
from app.models import Asset
import uuid

logger = logging.getLogger(__name__)

class ImportLogger:
    def __init__(self):
        self.logs = []

    def info(self, msg: str) -> None:
        self.logs.append(msg)
        logger.info(msg)

# Header Alias Registry - canonical names map to list of normalized string aliases
HEADER_ALIASES = {
    "ZONE_NUMBER": ["zone", "zoneno", "zonenumber"],
    "PATH_NAME": ["path", "pathname"],
    "START_POINT": ["startpoint", "startpointnumber"],
    "START_LATITUDE": ["latitudestart", "startlat"],
    "START_LONGITUDE": ["longitudestart", "startlon", "startlng"],
    "START_ALTITUDE": ["altitudestart", "startalt"],
    "END_POINT": ["endpoint", "endpointnumber"],
    "END_LATITUDE": ["latitudeend", "endlat"],
    "END_LONGITUDE": ["longitudeend", "endlon", "endlng"],
    "END_ALTITUDE": ["altitudeend", "endalt"],
    "ENABLED": ["active", "isenabled"]
}

REQUIRED_CANONICAL = [
    "ZONE_NUMBER",
    "PATH_NAME",
    "START_POINT",
    "START_LATITUDE",
    "START_LONGITUDE",
    "END_POINT",
    "END_LATITUDE",
    "END_LONGITUDE"
]


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = math.sin(delta_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


class MapConfigService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_summary(self, asset_id: uuid.UUID = None) -> MapConfigSummary:
        """Returns the summary of the active configuration."""
        query = select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.is_active == True)
        if asset_id:
            query = query.where(PIDSZoneUploadMeta.asset_id == asset_id)
            
        result = await self.db.execute(query)
        meta = result.scalar_one_or_none()

        zones = []
        if meta:
            zones_result = await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.meta_id == meta.id)
                .options(
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.start_point),
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.end_point),
                )
            )
            zones = zones_result.scalars().all()

        return MapConfigSummary(
            meta=meta,
            zones=list(zones),
        )

    async def _update_meta_stats(self, meta_id: uuid.UUID) -> None:
        """Recalculates total_zones, total_paths, total_points from DB for a given meta_id."""
        from sqlalchemy import func
        meta = await self.db.get(PIDSZoneUploadMeta, meta_id)
        if meta is None:
            return

        await self.db.flush()

        zones_res = await self.db.execute(
            select(PIDSMapZone).where(PIDSMapZone.meta_id == meta_id)
        )
        zones = zones_res.scalars().all()
        meta.total_zones = len(zones)

        if not zones:
            meta.total_paths = 0
            meta.total_points = 0
        else:
            zone_ids = [z.id for z in zones]
            paths_cnt = (
                await self.db.execute(
                    select(func.count(PIDSMapPath.id)).where(PIDSMapPath.zone_id.in_(zone_ids))
                )
            ).scalar_one() or 0

            points_cnt = (
                await self.db.execute(
                    select(func.count(PIDSMapPoint.id)).where(PIDSMapPoint.zone_id.in_(zone_ids))
                )
            ).scalar_one() or 0

            meta.total_paths = paths_cnt
            meta.total_points = points_cnt

        await self.db.flush()

    async def get_combined_map_config(self, asset_ids: list[uuid.UUID] | None = None) -> MapConfigSummary:
        """Returns a combined map config containing zones from all requested active map configs."""
        from sqlalchemy import func

        if asset_ids:
            assets_res = await self.db.execute(select(Asset).where(Asset.id.in_(asset_ids)))
            for asset in assets_res.scalars().all():
                await self.try_link_pending_zones(asset)
        else:
            assets_res = await self.db.execute(select(Asset).where(Asset.type == "PIDS_NODE", Asset.status == "ACTIVE"))
            for asset in assets_res.scalars().all():
                await self.try_link_pending_zones(asset)

        # Determine target asset IDs
        target_asset_ids: list[uuid.UUID] = []
        if asset_ids:
            target_asset_ids = list(asset_ids)
        else:
            active_assets_res = await self.db.execute(
                select(Asset.id).where(Asset.type == "PIDS_NODE", Asset.status == "ACTIVE")
            )
            target_asset_ids = list(active_assets_res.scalars().all())

        # Query active metas
        active_metas_res = await self.db.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.is_active == True)  # noqa: E712
        )
        active_metas = active_metas_res.scalars().all()

        asset_meta_map: dict[uuid.UUID, PIDSZoneUploadMeta] = {}
        null_meta: PIDSZoneUploadMeta | None = None

        for meta in active_metas:
            # Check actual zone count in DB
            zone_count = (
                await self.db.execute(
                    select(func.count(PIDSMapZone.id)).where(PIDSMapZone.meta_id == meta.id)
                )
            ).scalar_one() or 0

            # Keep total_zones in sync
            if meta.total_zones != zone_count:
                meta.total_zones = zone_count
                await self.db.flush()

            if zone_count > 0:
                if meta.asset_id is not None:
                    asset_meta_map[meta.asset_id] = meta
                elif null_meta is None:
                    null_meta = meta

        selected_metas: list[PIDSZoneUploadMeta] = []
        meta_to_asset_id: dict[uuid.UUID, uuid.UUID] = {}

        if target_asset_ids:
            for aid in target_asset_ids:
                if aid in asset_meta_map:
                    m = asset_meta_map[aid]
                    if m not in selected_metas:
                        selected_metas.append(m)
                    meta_to_asset_id[m.id] = aid
                elif null_meta is not None:
                    if null_meta not in selected_metas:
                        selected_metas.append(null_meta)
                    meta_to_asset_id[null_meta.id] = aid
        else:
            if null_meta is not None:
                selected_metas.append(null_meta)

        if not selected_metas:
            return MapConfigSummary(meta=None, zones=[])

        selected_meta_ids = [m.id for m in selected_metas]
        zones_result = await self.db.execute(
            select(PIDSMapZone)
            .where(PIDSMapZone.meta_id.in_(selected_meta_ids))
            .options(
                selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.start_point),
                selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.end_point),
            )
            .order_by(PIDSMapZone.zone_number)
        )
        all_fetched_zones = zones_result.scalars().all()

        final_zones: list[PIDSMapZone] = []
        for z in all_fetched_zones:
            assigned_asset = meta_to_asset_id.get(z.meta_id, getattr(z, "asset_id", None))
            for m in selected_metas:
                if m.id == z.meta_id and m.asset_id is not None:
                    assigned_asset = m.asset_id
                    break
            setattr(z, "asset_id", assigned_asset)
            final_zones.append(z)

        from datetime import datetime, timezone
        combined_meta = PIDSZoneUploadMeta(
            id=uuid.uuid4(),
            uploaded_at=datetime.now(timezone.utc),
            total_zones=len(final_zones),
            total_paths=sum(len(z.paths) for z in final_zones),
            total_points=sum(len(z.paths) * 2 for z in final_zones),
            filename=None,
            status="SUCCESS",
            is_active=True,
        )

        return MapConfigSummary(
            meta=combined_meta,
            zones=final_zones,
        )

    async def delete_config(self) -> None:
        """Clears all map configuration. DEPRECATED but kept for backwards compatibility if needed."""
        await self.db.execute(delete(PIDSZoneUploadMeta))
        await self.db.flush()
        await self.db.commit()

    async def list_configs(self, asset_id: uuid.UUID = None) -> list[PIDSZoneUploadMetaListRead]:
        """Lists all uploaded configurations."""
        query = select(PIDSZoneUploadMeta).order_by(desc(PIDSZoneUploadMeta.uploaded_at))
        if asset_id:
            query = query.where(PIDSZoneUploadMeta.asset_id == asset_id)
            
        result = await self.db.execute(query)
        return result.scalars().all()

    async def set_active_config(self, meta_id: uuid.UUID) -> None:
        """Sets a specific configuration as active and deactivates others."""
        await self.db.execute(update(PIDSZoneUploadMeta).values(is_active=False))
        result = await self.db.execute(update(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.id == meta_id).values(is_active=True))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Configuration not found")
        await self.db.flush()
        await self.db.commit()

    async def delete_specific_config(self, meta_id: uuid.UUID) -> None:
        """Deletes a specific map configuration."""
        result = await self.db.execute(delete(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.id == meta_id))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Configuration not found")
        await self.db.flush()
        await self.db.commit()

    async def upload_config(self, file: UploadFile, asset_id: uuid.UUID) -> MapConfigSummary:
        """Parses an uploaded Excel file, validates topology and GIS data, and sets it as the active configuration."""
        import_logger = ImportLogger()
        if not file.filename or not (file.filename.endswith(".xlsx") or file.filename.endswith(".xls")):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must be an Excel spreadsheet (.xlsx or .xls)")

        content = await file.read()
        try:
            wb = openpyxl.load_workbook(filename=BytesIO(content), data_only=True)
            sheet = wb.active
        except Exception as e:
            import_logger.info(f"Failed to parse Excel file: {e}")
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Failed to read Excel file. It may be corrupted.")

        rows = list(sheet.iter_rows(values_only=True))
        if not rows:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Excel file is empty")

        # Process Headers with Normalization
        raw_headers = [str(h).strip() if h else "" for h in rows[0]]
        canonical_to_index = {}

        def normalize_string(s: str) -> str:
            if not s:
                return ""
            return re.sub(r'[\s_\-]+', '', str(s)).lower()

        def resolve_canonical(raw_header: str) -> str | None:
            norm = normalize_string(raw_header)
            if not norm:
                return None
            for canonical, aliases in HEADER_ALIASES.items():
                if norm == normalize_string(canonical):
                    return canonical
                for alias in aliases:
                    if norm == alias:
                        return canonical
            return None

        for idx, raw in enumerate(raw_headers):
            canonical = resolve_canonical(raw)
            if canonical:
                canonical_to_index[canonical] = idx
        
        # Validation of required fields
        for req in REQUIRED_CANONICAL:
            if req not in canonical_to_index:
                # Format friendly aliases list
                aliases_list = "\n".join([f"• {req}"] + [f"• {a}" for a in HEADER_ALIASES.get(req, [])])
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Missing required canonical field:\n\n{req}\n\n"
                        f"Accepted aliases:\n\n{aliases_list}"
                    )
                )

        # Intermediate data structures
        zones_data = {}         # zone_num -> list of path dicts
        points_data = {}        # (zone_num, point_num) -> (lat, lng, alt)

        def get_val(col_name: str, row_tuple: tuple) -> Any:
            idx = canonical_to_index.get(col_name)
            if idx is None or idx >= len(row_tuple):
                return None
            return row_tuple[idx]

        for row_idx, row in enumerate(rows[1:], start=2):
            if all(cell is None for cell in row):
                continue

            try:
                zone_num = int(get_val("ZONE_NUMBER", row))
                path_name = str(get_val("PATH_NAME", row)).strip()
                start_pt_num = int(get_val("START_POINT", row))
                start_lat = float(get_val("START_LATITUDE", row))
                start_lng = float(get_val("START_LONGITUDE", row))
                
                start_alt_raw = get_val("START_ALTITUDE", row)
                start_alt = float(start_alt_raw) if start_alt_raw is not None else 0.0
                
                end_pt_num = int(get_val("END_POINT", row))
                end_lat = float(get_val("END_LATITUDE", row))
                end_lng = float(get_val("END_LONGITUDE", row))
                
                end_alt_raw = get_val("END_ALTITUDE", row)
                end_alt = float(end_alt_raw) if end_alt_raw is not None else 0.0
                
                enabled_raw = get_val("ENABLED", row)
                if isinstance(enabled_raw, str):
                    enabled = enabled_raw.strip().lower() in ["true", "1", "yes", "y"]
                elif enabled_raw is not None:
                    enabled = bool(enabled_raw)
                else:
                    enabled = True

            except (ValueError, TypeError) as e:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid data type on row {row_idx}: {e}")

            # Validate coordinates bounds
            for lat in (start_lat, end_lat):
                if not -90 <= lat <= 90:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid latitude on row {row_idx}: {lat}")
            for lng in (start_lng, end_lng):
                if not -180 <= lng <= 180:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid longitude on row {row_idx}: {lng}")

            # Validate point conflicts
            for pt_num, lat, lng, alt in [(start_pt_num, start_lat, start_lng, start_alt), (end_pt_num, end_lat, end_lng, end_alt)]:
                key = (zone_num, pt_num)
                if key in points_data:
                    ex_lat, ex_lng, ex_alt = points_data[key]
                    if not (math.isclose(ex_lat, lat, abs_tol=1e-6) and math.isclose(ex_lng, lng, abs_tol=1e-6)):
                        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Point {pt_num} in Zone {zone_num} has conflicting coordinates defined across different paths.")
                else:
                    points_data[key] = (lat, lng, alt)

            if zone_num not in zones_data:
                zones_data[zone_num] = []

            # Validate duplicate path name within the same zone
            if any(p["path_name"] == path_name for p in zones_data[zone_num]):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Duplicate path name '{path_name}' in Zone {zone_num} on row {row_idx}.")

            # Validate topology (must connect to previous path in this zone)
            if zones_data[zone_num]:
                prev_path = zones_data[zone_num][-1]
                if prev_path["end_pt_num"] != start_pt_num:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Topology broken in Zone {zone_num} at row {row_idx}: Path '{path_name}' starts at Point {start_pt_num}, but previous path ended at Point {prev_path['end_pt_num']}."
                    )

            zones_data[zone_num].append({
                "row_idx": row_idx,
                "path_name": path_name,
                "start_pt_num": start_pt_num,
                "end_pt_num": end_pt_num,
                "is_enabled": enabled,
            })

        # Deactivate previous configs
        await self.db.execute(update(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id == asset_id).values(is_active=False))

        # Database Insertion & Calculation
        total_paths = 0
        total_zones = len(zones_data)
        meta_id = uuid.uuid4()
        
        # Create meta record early for relationship graphing
        meta = PIDSZoneUploadMeta(
            id=meta_id,
            asset_id=asset_id,
            total_zones=total_zones,
            total_paths=0,  # Will update after loop
            total_points=0, # Will update after loop
            filename=file.filename,
            status="SUCCESS",
            is_active=True,
            parse_logs=import_logger.logs,
        )
        self.db.add(meta)

        # Dictionary to keep track of point DB objects to avoid recreating
        db_points: dict[tuple[int, int], PIDSMapPoint] = {}

        for zone_num, paths in zones_data.items():
            zone = PIDSMapZone(id=uuid.uuid4(), meta=meta, zone_number=zone_num, name=f"Zone {zone_num}")
            self.db.add(zone)
            print(f"[MAP IMPORT TRACE] Added zone {zone.id} with meta relationship")

            cumulative_dist = 0.0
            zone_lats = []
            zone_lngs = []

            import_logger.info(f"[ZONE IMPORT DEBUG] ================= Processing Zone {zone_num} =================")

            for seq, p_data in enumerate(paths, start=1):
                start_key = (zone_num, p_data["start_pt_num"])
                end_key = (zone_num, p_data["end_pt_num"])

                # Create start point if not exists
                start_exists = start_key in db_points
                if not start_exists:
                    lat, lng, alt = points_data[start_key]
                    pt = PIDSMapPoint(zone=zone, point_number=start_key[1], latitude=lat, longitude=lng, altitude=alt)
                    self.db.add(pt)
                    db_points[start_key] = pt
                    zone_lats.append(lat)
                    zone_lngs.append(lng)

                # Create end point if not exists
                end_exists = end_key in db_points
                if not end_exists:
                    lat, lng, alt = points_data[end_key]
                    pt = PIDSMapPoint(zone=zone, point_number=end_key[1], latitude=lat, longitude=lng, altitude=alt)
                    self.db.add(pt)
                    db_points[end_key] = pt
                    zone_lats.append(lat)
                    zone_lngs.append(lng)

                start_pt = db_points[start_key]
                end_pt = db_points[end_key]

                # GIS Calculations
                length_m = haversine_distance(start_pt.latitude, start_pt.longitude, end_pt.latitude, end_pt.longitude)
                
                import_logger.info(
                    f"[ZONE IMPORT DEBUG]\n"
                    f"------------------------------------------------\n"
                    f"Row {p_data['row_idx']}\n"
                    f"Zone: {zone_num}\n"
                    f"Path: {p_data['path_name']}\n"
                    f"Start Point: {start_pt.point_number}\n"
                    f"End Point: {end_pt.point_number}\n"
                    f"Length: {length_m:.2f} m\n"
                    f"Sequence: {seq}\n"
                    f"Existing Start Point: {'Yes' if start_exists else 'No'}\n"
                    f"Existing End Point: {'Yes' if end_exists else 'No'}\n"
                    f"------------------------------------------------"
                )

                path = PIDSMapPath(
                    zone=zone,
                    path_name=p_data["path_name"],
                    start_point=start_pt,
                    end_point=end_pt,
                    sequence_no=seq,
                    is_enabled=p_data["is_enabled"],
                    path_length_m=length_m,
                    cumulative_start_m=cumulative_dist,
                    cumulative_end_m=cumulative_dist + length_m,
                )
                self.db.add(path)
                cumulative_dist += length_m
                total_paths += 1

            # Zone Statistics & Bounds
            zone.total_paths = len(paths)
            zone.total_points = len(set([p["start_pt_num"] for p in paths] + [p["end_pt_num"] for p in paths]))
            zone.total_length_m = cumulative_dist
            
            if zone_lats and zone_lngs:
                zone.min_latitude = min(zone_lats)
                zone.max_latitude = max(zone_lats)
                zone.min_longitude = min(zone_lngs)
                zone.max_longitude = max(zone_lngs)
                zone.center_latitude = sum(zone_lats) / len(zone_lats)
                zone.center_longitude = sum(zone_lngs) / len(zone_lngs)

            import_logger.info(
                f"[ZONE IMPORT DEBUG] Zone {zone_num} Summary:\n"
                f"Total Points: {zone.total_points}\n"
                f"Total Paths: {zone.total_paths}\n"
                f"Total Length: {zone.total_length_m:.2f} m\n"
                f"Zone Bounds: [{zone.min_latitude:.5f}, {zone.min_longitude:.5f}] to [{zone.max_latitude:.5f}, {zone.max_longitude:.5f}]\n"
                f"Zone Center: [{zone.center_latitude:.5f}, {zone.center_longitude:.5f}]"
            )

        import_logger.info(
            f"[ZONE IMPORT DEBUG] Final Upload Summary:\n"
            f"Total Zones: {total_zones}\n"
            f"Total Paths: {total_paths}"
        )

        # Update meta record statistics before flush
        meta.total_paths = total_paths
        meta.total_points = len(db_points)

        print("[MAP IMPORT TRACE] Pre-flush")
        await self.db.flush()
        print("[MAP IMPORT TRACE] Post-flush")
        
        await self.db.commit()
        print("[MAP IMPORT TRACE] Post-commit")
        return await self.get_summary(asset_id=asset_id)
    
    
    # ── Manual / individual zone editing (mirrors ElectricFence path service) ──

    async def _get_or_create_manual_meta(self, asset_id: uuid.UUID) -> PIDSZoneUploadMeta:
        """
        Individual zone create/edit/delete operations need somewhere to live.
        We reuse the asset's currently-active meta row if one exists; otherwise
        we create a fresh, empty, active meta row to hold manually-managed zones.
        """
        existing = (
            await self.db.execute(
                select(PIDSZoneUploadMeta).where(
                    PIDSZoneUploadMeta.asset_id == asset_id,
                    PIDSZoneUploadMeta.is_active == True,  # noqa: E712
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return existing

        meta = PIDSZoneUploadMeta(
            id=uuid.uuid4(),
            asset_id=asset_id,
            filename=None,
            status="SUCCESS",
            is_active=True,
        )
        self.db.add(meta)
        await self.db.flush()
        return meta

    def _build_zone_geometry(
        self,
        zone: PIDSMapZone,
        start: tuple[float, float],
        end: tuple[float, float],
        mid_points: list[tuple[float, float]],
    ) -> None:
        """Populate points + sequential paths for a zone from start/mid/end coords."""
        ordered = [start, *mid_points, end]
        points: list[PIDSMapPoint] = []
        for i, (lat, lon) in enumerate(ordered, start=1):
            pt = PIDSMapPoint(
                id=uuid.uuid4(),
                zone_id=zone.id,
                point_number=i,
                latitude=lat,
                longitude=lon,
                altitude=0.0,
            )
            self.db.add(pt)
            points.append(pt)

        cumulative = 0.0
        for i in range(len(points) - 1):
            length_m = haversine_distance(
                points[i].latitude, points[i].longitude,
                points[i + 1].latitude, points[i + 1].longitude,
            )
            path = PIDSMapPath(
                id=uuid.uuid4(),
                zone_id=zone.id,
                path_name=f"Segment {i + 1}",
                start_point_id=points[i].id,
                end_point_id=points[i + 1].id,
                sequence_no=i + 1,
                is_enabled=True,
                path_length_m=length_m,
                cumulative_start_m=cumulative,
                cumulative_end_m=cumulative + length_m,
            )
            self.db.add(path)
            cumulative += length_m

        zone.total_points = len(points)
        zone.total_paths = max(0, len(points) - 1)
        zone.total_length_m = cumulative

    async def create_zone_directly(
        self,
        asset_id: uuid.UUID,
        zone_number: int,
        start_lat: float, start_lon: float,
        end_lat: float, end_lon: float,
        mid_points: list[tuple[float, float]],
    ) -> PIDSMapZone:
        meta = await self._get_or_create_manual_meta(asset_id)

        existing = (
            await self.db.execute(
                select(PIDSMapZone).where(
                    PIDSMapZone.meta_id == meta.id,
                    PIDSMapZone.zone_number == zone_number,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise ValueError(f"Zone {zone_number} already exists for this asset.")

        zone = PIDSMapZone(
            id=uuid.uuid4(),
            meta_id=meta.id,
            zone_number=zone_number,
            name=f"Zone {zone_number}",
        )
        self.db.add(zone)
        await self.db.flush()

        self._build_zone_geometry(zone, (start_lat, start_lon), (end_lat, end_lon), mid_points)
        await self._update_meta_stats(meta.id)
        await self.db.commit()
        # await self.db.refresh(zone)
        # return zone
        return await self._get_zone_full(zone.id)

    async def _get_zone_full(self, zone_id: uuid.UUID) -> PIDSMapZone:
        zone = (
            await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.id == zone_id)
                # .options(selectinload(PIDSMapZone.points), selectinload(PIDSMapZone.paths))
                .options(
                    selectinload(PIDSMapZone.points),
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.start_point),
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.end_point),
                )
            )
        ).scalar_one()
        return zone
    # async def get_zones_for_asset(self, asset_id: uuid.UUID) -> list[PIDSMapZone]:
    #     meta = (
    async def get_zones_for_asset(self, asset_id: uuid.UUID) -> list[PIDSMapZone]:
        asset = await self.db.get(Asset, asset_id)
        if asset is not None:
            await self.try_link_pending_zones(asset)

        meta = (
            await self.db.execute(
                select(PIDSZoneUploadMeta).where(
                    PIDSZoneUploadMeta.asset_id == asset_id,
                    PIDSZoneUploadMeta.is_active == True,  # noqa: E712
                )
            )
        ).scalar_one_or_none()
        if meta is None:
            return []
        rows = (
            await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.meta_id == meta.id)
                # .options(selectinload(PIDSMapZone.points), selectinload(PIDSMapZone.paths))
                .options(
                    selectinload(PIDSMapZone.points),
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.start_point),
                    selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.end_point),
                )
                .order_by(PIDSMapZone.zone_number)
            )
        ).scalars().all()
        return rows

    async def add_zone_point(self, zone_id: uuid.UUID, lat: float, lon: float) -> PIDSMapZone:
        zone = (
            await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.id == zone_id)
                .options(selectinload(PIDSMapZone.points))
            )
        ).scalar_one_or_none()
        if zone is None:
            raise ValueError("Zone not found.")

        existing_points = sorted(zone.points, key=lambda p: p.point_number)
        coords = [(p.latitude, p.longitude) for p in existing_points]

        # Cheapest-insertion: find the edge where inserting adds least distance
        best_index = 1
        best_added_cost = None
        for i in range(len(coords) - 1):
            a, b = coords[i], coords[i + 1]
            existing = haversine_distance(a[0], a[1], b[0], b[1])
            via_new = haversine_distance(a[0], a[1], lat, lon) + haversine_distance(lat, lon, b[0], b[1])
            added = via_new - existing
            if best_added_cost is None or added < best_added_cost:
                best_added_cost = added
                best_index = i + 1

        coords.insert(best_index, (lat, lon))

        await self._rebuild_zone_from_coords(zone, coords)
        await self.db.commit()
        # await self.db.refresh(zone)
        # return zone
        return await self._get_zone_full(zone.id)


    async def update_zone_point(self, point_id: uuid.UUID, lat: float, lon: float) -> PIDSMapZone:
        point = (
            await self.db.execute(select(PIDSMapPoint).where(PIDSMapPoint.id == point_id))
        ).scalar_one_or_none()
        if point is None:
            raise ValueError("Point not found.")
        zone = (
            await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.id == point.zone_id)
                .options(selectinload(PIDSMapZone.points))
            )
        ).scalar_one_or_none()

        point.latitude = lat
        point.longitude = lon
        await self.db.flush()

        coords = [(p.latitude, p.longitude) for p in sorted(zone.points, key=lambda p: p.point_number)]
        await self._rebuild_zone_from_coords(zone, coords)
        await self.db.commit()
        # await self.db.refresh(zone)
        # return zone
        return await self._get_zone_full(zone.id)

    async def delete_zone_point(self, point_id: uuid.UUID) -> PIDSMapZone:
        point = (
            await self.db.execute(select(PIDSMapPoint).where(PIDSMapPoint.id == point_id))
        ).scalar_one_or_none()
        if point is None:
            raise ValueError("Point not found.")
        zone = (
            await self.db.execute(
                select(PIDSMapZone)
                .where(PIDSMapZone.id == point.zone_id)
                .options(selectinload(PIDSMapZone.points))
            )
        ).scalar_one_or_none()

        ordered = sorted(zone.points, key=lambda p: p.point_number)
        if len(ordered) <= 2:
            raise ValueError("Cannot delete - a zone must keep at least a start and an end point.")
        if point.id == ordered[0].id or point.id == ordered[-1].id:
            raise ValueError("Cannot delete the start or end point. Edit its coordinates instead.")

        coords = [(p.latitude, p.longitude) for p in ordered if p.id != point.id]
        await self._rebuild_zone_from_coords(zone, coords)
        await self.db.commit()
        # await self.db.refresh(zone)
        # return zone
        return await self._get_zone_full(zone.id)

    async def _rebuild_zone_from_coords(self, zone: PIDSMapZone, coords: list[tuple[float, float]]) -> None:
        """Wipe this zone's points/paths and rebuild them from a flat coordinate list."""
        await self.db.execute(delete(PIDSMapPath).where(PIDSMapPath.zone_id == zone.id))
        await self.db.execute(delete(PIDSMapPoint).where(PIDSMapPoint.zone_id == zone.id))
        await self.db.flush()
        start, end = coords[0], coords[-1]
        mids = coords[1:-1]
        self._build_zone_geometry(zone, start, end, mids)
        self.db.expire(zone, ["points", "paths"])
        await self._update_meta_stats(zone.meta_id)

    async def delete_zone(self, zone_id: uuid.UUID) -> bool:
        zone = await self.db.get(PIDSMapZone, zone_id)
        if zone is None:
            return False
        meta_id = zone.meta_id
        await self.db.delete(zone)
        await self.db.flush()
        await self._update_meta_stats(meta_id)
        await self.db.commit()
        return True

    # ── Bulk name-matched sync (mirrors sync_fence_paths_from_file) ──

    async def sync_zones_from_file(self, file_bytes: bytes, filename: str) -> PIDSZoneSyncResult:
        """
        Expected columns per row: device_name, zone_number, start_lat, start_lon,
        end_lat, end_lon, mid_points ("lat1,lon1; lat2,lon2").
        Matches rows to Assets by device_name == Asset.name.
        """
        wb = openpyxl.load_workbook(BytesIO(file_bytes), data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        headers = [str(h).strip().lower() if h else "" for h in rows[0]]

        def col(name: str, row: tuple) -> Any:
            try:
                return row[headers.index(name)]
            except (ValueError, IndexError):
                return None

        matched: list[str] = []
        unmatched: list[str] = []

        for row in rows[1:]:
            if all(c is None for c in row):
                continue
            device_name = str(col("device_name", row) or "").strip()
            if not device_name:
                continue

            try:
                zone_number = int(col("zone_number", row))
                start_lat = float(col("start_lat", row))
                start_lon = float(col("start_lon", row))
                end_lat = float(col("end_lat", row))
                end_lon = float(col("end_lon", row))
            except (TypeError, ValueError):
                unmatched.append(device_name)
                continue

            mid_raw = col("mid_points", row)
            mid_points: list[tuple[float, float]] = []
            if mid_raw:
                for chunk in str(mid_raw).split(";"):
                    parts = chunk.strip().split(",")
                    if len(parts) == 2:
                        try:
                            mid_points.append((float(parts[0]), float(parts[1])))
                        except ValueError:
                            pass

            asset = (
                await self.db.execute(select(Asset).where(Asset.name == device_name))
            ).scalar_one_or_none()

            if asset is None:
                pending = PIDSPendingZoneUpload(
                    id=uuid.uuid4(),
                    device_name=device_name,
                    zone_number=zone_number,
                    start_lat=start_lat, start_lon=start_lon,
                    end_lat=end_lat, end_lon=end_lon,
                    mid_points=[list(p) for p in mid_points],
                )
                self.db.add(pending)
                unmatched.append(device_name)
                continue

            try:
                await self.create_zone_directly(
                    asset.id, zone_number, start_lat, start_lon, end_lat, end_lon, mid_points,
                )
            except ValueError:
                pass  # zone already existed for this asset/number — leave as-is
            matched.append(device_name)

        await self.db.commit()
        return PIDSZoneSyncResult(matched=matched, unmatched=unmatched)

    async def try_link_pending_zones(self, asset: Asset) -> None:
        from sqlalchemy import func
        pending_rows = (
            await self.db.execute(
                select(PIDSPendingZoneUpload).where(
                    func.lower(PIDSPendingZoneUpload.device_name) == func.lower(asset.name)
                )
            )
        ).scalars().all()

        for pending in pending_rows:
            mid_points = [(p[0], p[1]) for p in pending.mid_points]
            try:
                await self.create_zone_directly(
                    asset.id, pending.zone_number,
                    pending.start_lat, pending.start_lon,
                    pending.end_lat, pending.end_lon,
                    mid_points,
                )
            except ValueError:
                pass
            await self.db.delete(pending)

        if pending_rows:
            await self.db.commit()

    async def list_pending_zone_uploads(self) -> list[PIDSPendingZoneUpload]:
        rows = await self.db.execute(select(PIDSPendingZoneUpload))
        return rows.scalars().all()

    async def delete_pending_zone_upload(self, pending_id: uuid.UUID) -> bool:
        pending = await self.db.get(PIDSPendingZoneUpload, pending_id)
        if pending is None:
            return False
        await self.db.delete(pending)
        await self.db.commit()
        return True
