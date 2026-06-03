import uuid
from fastapi import HTTPException, status
from app.schemas import AssetCreate, AssetUpdate

from sqlalchemy import select, func, delete
from sqlalchemy.ext.asyncio import AsyncSession
from geoalchemy2.elements import WKTElement
from app.models import Asset, DirectionFinderProfile, JammerProfile


def _normalize_asset_type(raw_type: str | None) -> str | None:
    if raw_type is None:
        return None
    normalized = raw_type.strip().upper().replace("-", "_").replace(" ", "_")
    while "__" in normalized:
        normalized = normalized.replace("__", "_")
    condensed = normalized.replace("_", "")
    if condensed in {"DF", "DIRECTIONFINDER"}:
        return "DIRECTION_FINDER"
    if condensed in {"C2", "C2NODE"}:
        return "C2_NODE"
    if condensed == "JAMMER":
        return "JAMMER"
    return normalized


def _asset_projection():
    """
    Select assets joined with DF profiles.
    Extracts lat/lon from the PostGIS Geography column via ST_X / ST_Y.
    WKB bytes are cast to geometry first so the accessor functions work on
    both Geography and Geometry column types.
    """
    return select(
        Asset.id,
        Asset.name,
        Asset.type,
        Asset.status,
        func.ST_Y(func.ST_GeomFromWKB(Asset.location)).label("latitude"),
        func.ST_X(func.ST_GeomFromWKB(Asset.location)).label("longitude"),
        Asset.height_m,
        Asset.range_m,
        Asset.bearing_deg,
        Asset.fov_deg,
        DirectionFinderProfile.survey_position_accuracy_m.label("df_radius_m"),
        Asset.created_at,
    ).outerjoin(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)


def _make_point(latitude: float, longitude: float) -> WKTElement:
    """Convert lat/lon float pair to a PostGIS WKT Geography point."""
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


async def create_asset(data: AssetCreate, db: AsyncSession):
    print(f"[ASSET CREATE] name={data.name!r} type={data.type!r} "
          f"lat={data.latitude} lon={data.longitude} range_m={data.range_m}")

    asset = Asset(
        name=data.name,
        type=_normalize_asset_type(data.type),
        status=data.status,
        location=_make_point(data.latitude, data.longitude),
        height_m=data.height_m,
        range_m=data.range_m,
        bearing_deg=data.bearing_deg,
        fov_deg=data.fov_deg,
    )

    db.add(asset)
    await db.commit()
    await db.refresh(asset)

    row = await db.execute(_asset_projection().where(Asset.id == asset.id))
    result = row.one()

    print(f"[DB INSERT] Asset saved: {result.name} (type={result.type}, "
          f"lat={result.latitude}, lon={result.longitude})")

    from app.core.websocket_manager import manager

    payload = {
        "id": str(result.id),
        "name": result.name,
        "type": result.type,
        "status": result.status,
        "latitude": result.latitude,
        "longitude": result.longitude,
        "height_m": result.height_m,
        "range_m": result.range_m,
        "bearing_deg": result.bearing_deg,
        "fov_deg": result.fov_deg,
    }

    # Operator tactical map merges position updates in real-time
    await manager.broadcast({"type": "asset_position_update", "data": payload})
    # Triggers a full reload on the operator map for new assets
    await manager.broadcast({"type": "asset_created", "data": payload})

    return result


async def update_asset(asset_id: uuid.UUID, data, db: AsyncSession):
    asset = (
        await db.execute(select(Asset).where(Asset.id == asset_id))
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found",
        )

    asset.name = data.name
    asset.type = _normalize_asset_type(data.type)
    asset.status = data.status
    asset.location = _make_point(data.latitude, data.longitude)
    asset.height_m = data.height_m
    asset.range_m = data.range_m
    asset.bearing_deg = data.bearing_deg
    asset.fov_deg = data.fov_deg

    await db.commit()

    row = await db.execute(_asset_projection().where(Asset.id == asset_id))
    result = row.one()

    from app.core.websocket_manager import manager

    await manager.broadcast(
        {
            "type": "asset_position_update",
            "data": {
                "id": str(asset_id),
                "name": result.name,
                "type": result.type,
                "status": result.status,
                "latitude": result.latitude,
                "longitude": result.longitude,
                "height_m": result.height_m,
                "range_m": result.range_m,
                "bearing_deg": result.bearing_deg,
                "fov_deg": result.fov_deg,
            },
        }
    )

    return result


async def delete_asset(asset_id: uuid.UUID, db: AsyncSession):
    asset = (
        await db.execute(select(Asset).where(Asset.id == asset_id))
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found",
        )

    await db.execute(
        delete(DirectionFinderProfile).where(
            DirectionFinderProfile.asset_id == asset_id
        )
    )
    await db.execute(delete(JammerProfile).where(JammerProfile.asset_id == asset_id))
    await db.delete(asset)
    await db.commit()


async def list_assets(db: AsyncSession):
    result = await db.execute(_asset_projection())
    return result.all()
