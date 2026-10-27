import uuid
from fastapi import HTTPException, status
from app.schemas import AssetCreate, AssetUpdate

from sqlalchemy import select, func, delete, case, or_
from sqlalchemy.ext.asyncio import AsyncSession
from geoalchemy2.elements import WKTElement
from geoalchemy2 import Geometry
from app.models import Asset, DirectionFinderProfile, JammerProfile, VMSCamera
from sqlalchemy import select, func
from app.models import Asset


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
    return (
        select(
            Asset.id,
            Asset.name,
            Asset.type,
            Asset.status,
            Asset.icon,
            Asset.color,
            case(
                (Asset.type == "DIRECTION_FINDER", func.coalesce(Asset.name, DirectionFinderProfile.network_node_id, Asset.signal_source)),
                else_=Asset.signal_source
            ).label("signal_source"),
            Asset.frequency.label("frequency"),
            Asset.ip_address.label("ip_address"),
            Asset.port.label("port"),
            Asset.operator_id.label("operator_id"),
            Asset.device_code.label("device_code"),
            Asset.apu_connection_type,
            Asset.apu_el_port,

            func.ST_Y(Asset.location.cast(Geometry)).label("latitude"),
            func.ST_X(Asset.location.cast(Geometry)).label("longitude"),
            Asset.height_m,
            Asset.range_m,
            Asset.bearing_deg,
            case(
                (Asset.type == "DIRECTION_FINDER", func.coalesce(Asset.fov_deg, 360.0)),
                else_=Asset.fov_deg
            ).label("fov_deg"),
            DirectionFinderProfile.survey_position_accuracy_m.label("df_radius_m"),
            Asset.created_at,
        )
        .outerjoin(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)
    )



async def create_asset(data, db: AsyncSession):
    asset = Asset(
        name=data.name,
        type=_normalize_asset_type(data.type),
        status=data.status,
        icon=getattr(data, "icon", None),
        color=getattr(data, "color", None),
        signal_source=data.signal_source,
        frequency=data.frequency,
        ip_address=getattr(data, "ip_address", None),
        port=getattr(data, "port", None),
        operator_id=getattr(data, "operator_id", None),
        device_code=getattr(data, "device_code", None),
        apu_connection_type=getattr(data, "apu_connection_type", None),
        apu_el_port=getattr(data, "apu_el_port", None),

        location=WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326),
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
        "icon": result.icon,
        "status": result.status,
        "latitude": result.latitude,
        "longitude": result.longitude,
        "height_m": result.height_m,
        "range_m": result.range_m,
        "bearing_deg": result.bearing_deg,
        "fov_deg": result.fov_deg,
        "color": result.color,
    }

    # Operator tactical map merges position updates in real-time
    await manager.broadcast({"type": "asset_position_update", "data": payload})
    # Triggers a full reload on the operator map for new assets
    await manager.broadcast({"type": "asset_created", "data": payload})

    # Invalidate DF resolver cache if this is or could be a DF asset
    from app.services.df_resolver import df_resolver
    df_resolver.invalidate_asset(asset_id=result.id, name=result.name)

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

    old_name = asset.name
    asset.name = data.name
    asset.type = _normalize_asset_type(data.type)
    asset.status = data.status
    asset.icon = getattr(data, "icon", None)
    asset.color = getattr(data, "color", None)
    asset.signal_source = data.signal_source
    asset.frequency = data.frequency
    asset.ip_address = getattr(data, "ip_address", None)
    asset.port = getattr(data, "port", None)
    asset.operator_id = getattr(data, "operator_id", None)
    asset.device_code = getattr(data, "device_code", None)
    # Older clients do not send the APU axis fields; keep the stored values then.
    if "apu_connection_type" in data.model_fields_set:
        asset.apu_connection_type = data.apu_connection_type
    if "apu_el_port" in data.model_fields_set:
        asset.apu_el_port = data.apu_el_port

    asset.location = WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326)

    asset.height_m = data.height_m
    asset.range_m = data.range_m
    asset.bearing_deg = data.bearing_deg
    asset.fov_deg = data.fov_deg


    await db.commit()

    # Invalidate DF resolver cache for previous name, new name, and asset ID
    from app.services.df_resolver import df_resolver
    df_resolver.invalidate_asset(asset_id=asset_id, name=old_name)
    df_resolver.invalidate_asset(asset_id=asset_id, name=data.name)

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
                "icon": result.icon,
                "status": result.status,
                "latitude": result.latitude,
                "longitude": result.longitude,
                "height_m": result.height_m,
                "range_m": result.range_m,
                "bearing_deg": result.bearing_deg,
                "fov_deg": result.fov_deg,
                "color": result.color,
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

    old_name = asset.name
    is_signal_analyzer = (asset.type or "").upper().replace("-", "_") == "SIGNAL_ANALYZER"

    await db.execute(
        delete(DirectionFinderProfile).where(
            DirectionFinderProfile.asset_id == asset_id
        )
    )
    await db.execute(delete(JammerProfile).where(JammerProfile.asset_id == asset_id))
    # await db.delete(asset)
    await db.execute(delete(Asset).where(Asset.id == asset_id))
    await db.commit()

    # Invalidate DF resolver cache for deleted asset
    from app.services.df_resolver import df_resolver
    df_resolver.invalidate_asset(asset_id=asset_id, name=old_name)

    if is_signal_analyzer:
        from app.services.decodio_config_service import sync_decodio_config_from_asset
        await sync_decodio_config_from_asset(db, asset=None)


async def list_assets(db: AsyncSession, exclude_unselected_cameras: bool = False):
    query = _asset_projection()
    if exclude_unselected_cameras:
        # Operator-facing views (tactical map) must hide camera-type assets whose
        # linked VMSCamera has been deselected by admin — same as the VMS module's
        # own Live View / alerts filtering. Admin asset management still sees all
        # assets by leaving exclude_unselected_cameras=False (the default).
        query = query.outerjoin(VMSCamera, VMSCamera.asset_id == Asset.id).where(
            or_(Asset.type != "CAMERA", VMSCamera.is_selected.is_(True))
        )
    result = await db.execute(query)
    return result.all()

async def get_asset_count(db):
    result = await db.execute(
        select(func.count(Asset.id))
    )
    return result.scalar() or 0


# ── Direction Finder Identity Resolution (Cached & Optimized) ───────────

from app.services.df_resolver import (
    ResolvedDfAsset,
    df_resolver,
    resolve_df_asset_identity_async,
    resolve_df_asset_identity_sync,
    resolve_df_asset_name,
    resolve_df_asset_async,
    resolve_df_asset_sync,
    resolve_df_asset_coordinates,
)
