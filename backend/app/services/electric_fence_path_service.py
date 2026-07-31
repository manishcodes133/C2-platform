import io
import math
import uuid
from typing import Any

import pandas as pd
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Asset, ElectricFenceFencePath, ElectricFencePendingUpload


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def _new_point(lat: float, lon: float) -> dict:
    return {"id": f"pt_{uuid.uuid4().hex[:12]}", "lat": float(lat), "lon": float(lon)}


def _cheapest_insertion(ordered_points: list[dict], new_point: dict) -> list[dict]:
    """
    Insert new_point into the ordered path at whichever consecutive pair (edge)
    it adds the LEAST extra distance to. This is the 'nearest-fit' behavior
    discussed: a point always slots in between the two existing points it
    belongs between, instead of just being appended at the end.
    """
    if len(ordered_points) < 2:
        return ordered_points + [new_point]

    best_index = 1
    best_added_cost = None
    for i in range(len(ordered_points) - 1):
        a, b = ordered_points[i], ordered_points[i + 1]
        existing = _haversine_m(a["lat"], a["lon"], b["lat"], b["lon"])
        via_new = _haversine_m(a["lat"], a["lon"], new_point["lat"], new_point["lon"]) + \
            _haversine_m(new_point["lat"], new_point["lon"], b["lat"], b["lon"])
        added_cost = via_new - existing
        if best_added_cost is None or added_cost < best_added_cost:
            best_added_cost = added_cost
            best_index = i + 1

    result = ordered_points[:]
    result.insert(best_index, new_point)
    return result


def build_path_from_scratch(
    start_lat: float,
    start_lon: float,
    end_lat: float,
    end_lon: float,
    mid_points: list[tuple[float, float]],
) -> list[dict]:
    """
    Fresh nearest-fit build used on file upload (full resync):
    start with [start, end], then insert each mid-point one at a time
    using cheapest-insertion.
    """
    path = [_new_point(start_lat, start_lon), _new_point(end_lat, end_lon)]
    for lat, lon in mid_points:
        path = _cheapest_insertion(path, _new_point(lat, lon))
    return path


def insert_point_into_path(ordered_points: list[dict], lat: float, lon: float) -> list[dict]:
    """
    Incremental add: insert ONE new point into an already-persisted path
    without recomputing or disturbing the rest of the sequence.
    """
    return _cheapest_insertion(ordered_points, _new_point(lat, lon))


def _parse_mid_points(raw: Any) -> list[tuple[float, float]]:
    """
    mid_points cell format: "lat1,lon1; lat2,lon2; lat3,lon3"
    Order in the cell does not matter - nearest-fit resolves placement.
    """
    if raw is None or (isinstance(raw, float) and math.isnan(raw)):
        return []
    text = str(raw).strip()
    if not text:
        return []
    points: list[tuple[float, float]] = []
    for chunk in text.split(";"):
        chunk = chunk.strip()
        if not chunk:
            continue
        parts = chunk.split(",")
        if len(parts) != 2:
            continue
        try:
            points.append((float(parts[0].strip()), float(parts[1].strip())))
        except ValueError:
            continue
    return points


async def sync_fence_paths_from_file(file_bytes: bytes, filename: str, db: AsyncSession) -> dict:
    """
    Full resync from an uploaded CSV/Excel file.
    Expected columns: device_name, start_lat, start_long, end_lat, end_long, mid_points
    Matches rows to Assets by device_name == Asset.name.
    Devices in the file with no matching asset are reported as 'unmatched'.
    Existing assets NOT present in the file are left untouched.
    """
    name = filename.lower()
    if name.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(file_bytes))
    else:
        df = pd.read_excel(io.BytesIO(file_bytes))

    df.columns = [str(c).strip() for c in df.columns]
    required_cols = {"device_name", "start_lat", "start_long", "end_lat", "end_long"}
    missing = required_cols - set(df.columns)
    if missing:
        raise ValueError(f"Missing required columns: {', '.join(sorted(missing))}")

    matched: list[str] = []
    unmatched: list[str] = []

    for _, row in df.iterrows():
        device_name = str(row.get("device_name", "")).strip()
        if not device_name:
            continue

        asset = (
            await db.execute(select(Asset).where(Asset.name == device_name))
        ).scalar_one_or_none()

        try:
            start_lat = float(row["start_lat"])
            start_lon = float(row["start_long"])
            end_lat = float(row["end_lat"])
            end_lon = float(row["end_long"])
        except (ValueError, TypeError):
            unmatched.append(device_name)
            continue

        mid_points = _parse_mid_points(row.get("mid_points"))

        if asset is None:
            pending = (
                await db.execute(
                    select(ElectricFencePendingUpload).where(
                        ElectricFencePendingUpload.device_name == device_name
                    )
                )
            ).scalar_one_or_none()
            if pending is None:
                pending = ElectricFencePendingUpload(device_name=device_name)
                db.add(pending)
            pending.start_lat = start_lat
            pending.start_lon = start_lon
            pending.end_lat = end_lat
            pending.end_lon = end_lon
            pending.mid_points = [list(p) for p in mid_points]
            unmatched.append(device_name)
            continue

        ordered_points = build_path_from_scratch(start_lat, start_lon, end_lat, end_lon, mid_points)

        existing = (
            await db.execute(
                select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset.id)
            )
        ).scalar_one_or_none()

        if existing is None:
            existing = ElectricFenceFencePath(asset_id=asset.id)
            db.add(existing)

        existing.start_lat = start_lat
        existing.start_lon = start_lon
        existing.end_lat = end_lat
        existing.end_lon = end_lon
        existing.ordered_points = ordered_points

        matched.append(device_name)

    await db.commit()
    return {"matched": matched, "unmatched": unmatched}


async def add_point_to_fence_path(asset_id, lat: float, lon: float, db: AsyncSession) -> ElectricFenceFencePath:
    path = (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset_id)
        )
    ).scalar_one_or_none()

    if path is None:
        raise ValueError(
            "No fence path exists for this asset yet. Upload a file first to set start/end points."
        )

    path.ordered_points = insert_point_into_path(path.ordered_points, lat, lon)
    await db.commit()
    await db.refresh(path)
    return path

async def update_fence_path_point(asset_id, point_id: str, lat: float, lon: float, db: AsyncSession) -> ElectricFenceFencePath:
    path = (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset_id)
        )
    ).scalar_one_or_none()

    if path is None:
        raise ValueError("No fence path exists for this asset.")

    points = list(path.ordered_points)
    index = next((i for i, p in enumerate(points) if p["id"] == point_id), None)
    if index is None:
        raise ValueError("Point not found in this fence path.")

    points[index] = {"id": point_id, "lat": float(lat), "lon": float(lon)}
    path.ordered_points = points

    if index == 0:
        path.start_lat = float(lat)
        path.start_lon = float(lon)
    elif index == len(points) - 1:
        path.end_lat = float(lat)
        path.end_lon = float(lon)

    await db.commit()
    await db.refresh(path)
    return path


async def delete_fence_path_point(asset_id, point_id: str, db: AsyncSession) -> ElectricFenceFencePath:
    path = (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset_id)
        )
    ).scalar_one_or_none()

    if path is None:
        raise ValueError("No fence path exists for this asset.")

    points = list(path.ordered_points)
    if len(points) <= 2:
        raise ValueError("Cannot delete - a fence path must keep at least a start and an end point.")

    index = next((i for i, p in enumerate(points) if p["id"] == point_id), None)
    if index is None:
        raise ValueError("Point not found in this fence path.")

    if index == 0 or index == len(points) - 1:
        raise ValueError("Cannot delete the start or end point. Edit its coordinates instead, or re-upload to replace it.")

    points.pop(index)
    path.ordered_points = points
    await db.commit()
    await db.refresh(path)
    return path
    
async def list_fence_paths(db: AsyncSession):
    rows = await db.execute(select(ElectricFenceFencePath))
    return rows.scalars().all()


async def get_fence_path(asset_id, db: AsyncSession):
    return (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset_id)
        )
    ).scalar_one_or_none()

async def try_link_pending_fence_path(asset, db: AsyncSession) -> ElectricFenceFencePath | None:
    pending = (
        await db.execute(
            select(ElectricFencePendingUpload).where(
                ElectricFencePendingUpload.device_name == asset.name
            )
        )
    ).scalar_one_or_none()

    if pending is None:
        return None

    mid_points = [(p[0], p[1]) for p in pending.mid_points]
    ordered_points = build_path_from_scratch(
        pending.start_lat, pending.start_lon, pending.end_lat, pending.end_lon, mid_points
    )

    existing = (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset.id)
        )
    ).scalar_one_or_none()

    if existing is None:
        existing = ElectricFenceFencePath(asset_id=asset.id)
        db.add(existing)

    existing.start_lat = pending.start_lat
    existing.start_lon = pending.start_lon
    existing.end_lat = pending.end_lat
    existing.end_lon = pending.end_lon
    existing.ordered_points = ordered_points

    await db.commit()
    await db.refresh(existing)
    return existing


async def list_pending_uploads(db: AsyncSession):
    rows = await db.execute(select(ElectricFencePendingUpload))
    return rows.scalars().all()


async def delete_pending_upload(pending_id, db: AsyncSession) -> bool:
    pending = await db.get(ElectricFencePendingUpload, pending_id)
    if pending is None:
        return False
    await db.delete(pending)
    await db.commit()
    return True


async def create_fence_path_directly(
    asset_id,
    start_lat: float,
    start_lon: float,
    end_lat: float,
    end_lon: float,
    mid_points: list[tuple[float, float]],
    db: AsyncSession,
) -> ElectricFenceFencePath:
    ordered_points = build_path_from_scratch(start_lat, start_lon, end_lat, end_lon, mid_points)

    existing = (
        await db.execute(
            select(ElectricFenceFencePath).where(ElectricFenceFencePath.asset_id == asset_id)
        )
    ).scalar_one_or_none()

    if existing is None:
        existing = ElectricFenceFencePath(asset_id=asset_id)
        db.add(existing)

    existing.start_lat = start_lat
    existing.start_lon = start_lon
    existing.end_lat = end_lat
    existing.end_lon = end_lon
    existing.ordered_points = ordered_points

    await db.commit()
    await db.refresh(existing)
    return existing