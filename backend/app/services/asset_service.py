import uuid
from fastapi import HTTPException, status
from app.schemas import AssetCreate, AssetUpdate

from sqlalchemy import select, func, delete, case, or_, update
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
            Asset.tcp_port.label("tcp_port"),
            Asset.circle_range_km.label("circle_range_km"),
            Asset.connection_status.label("connection_status"),
            Asset.health_status.label("health_status"),
            Asset.last_seen_at.label("last_seen_at"),
            Asset.updated_at.label("updated_at"),
            Asset.device_code.label("device_code"),
            Asset.apu_connection_type,
            Asset.apu_el_port,
            Asset.apu_range_factor,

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



async def _ensure_apu_unique(data, db: AsyncSession, exclude_id: uuid.UUID | None = None) -> None:
    """Reject an APU whose name or connection (IP:port / COM port) is already used by another APU."""
    conditions = []
    name = (getattr(data, "name", None) or "").strip()
    if name:
        conditions.append(func.lower(func.trim(Asset.name)) == name.lower())

    ip = (getattr(data, "ip_address", None) or "").strip()
    port = getattr(data, "port", None)
    if ip and port is not None:
        conditions.append((Asset.ip_address == ip) & (Asset.port == port))

    com = (getattr(data, "device_code", None) or "").strip()
    if com:
        conditions.append(func.upper(Asset.device_code) == com.upper())

    if not conditions:
        return

    query = select(Asset).where(func.upper(Asset.type) == "APU", or_(*conditions))
    if exclude_id is not None:
        query = query.where(Asset.id != exclude_id)

    for existing in (await db.execute(query)).scalars().all():
        if name and (existing.name or "").strip().lower() == name.lower():
            reason = "the same name"
        elif com and (existing.device_code or "").strip().upper() == com.upper():
            reason = f"the same COM port ({com})"
        else:
            reason = f"the same connection ({ip}:{port})"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f'APU "{existing.name}" already exists with {reason}.',
        )


async def create_asset(data, db: AsyncSession):
    norm_type = _normalize_asset_type(data.type)
    if norm_type == "APU":
        await _ensure_apu_unique(data, db)
    tcp_port = getattr(data, "tcp_port", None)
    circle_range_km = getattr(data, "circle_range_km", None)
    range_m = getattr(data, "range_m", None)

    if circle_range_km is not None and circle_range_km > 0 and range_m is None:
        range_m = round(circle_range_km * 1000.0, 2)
    elif range_m is not None and range_m > 0 and circle_range_km is None:
        circle_range_km = round(range_m / 1000.0, 3)

    # Validate active port uniqueness for Radar assets
    if norm_type == "RADAR" and tcp_port is not None and getattr(data, "status", "ACTIVE") == "ACTIVE":
        existing = await db.execute(
            select(Asset).where(
                func.upper(Asset.type) == "RADAR",
                func.upper(Asset.status) == "ACTIVE",
                Asset.tcp_port == tcp_port,
            )
        )
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"TCP port {tcp_port} is already assigned to another active Radar asset",
            )

    asset = Asset(
        name=data.name,
        type=norm_type,
        status=data.status,
        icon=getattr(data, "icon", None),
        color=getattr(data, "color", None),
        signal_source=data.signal_source,
        frequency=data.frequency,
        ip_address=getattr(data, "ip_address", None),
        port=getattr(data, "port", None),
        operator_id=getattr(data, "operator_id", None),
        tcp_port=tcp_port,
        circle_range_km=circle_range_km,
        connection_status="DISCONNECTED",
        health_status="HEALTHY",
        device_code=getattr(data, "device_code", None),
        apu_connection_type=getattr(data, "apu_connection_type", None),
        apu_el_port=getattr(data, "apu_el_port", None),
        apu_range_factor=getattr(data, "apu_range_factor", None),

        location=WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326),
        height_m=data.height_m,
        range_m=range_m,
        bearing_deg=data.bearing_deg,
        fov_deg=data.fov_deg,
    )

    db.add(asset)
    await db.commit()
    await db.refresh(asset)

    row = await db.execute(_asset_projection().where(Asset.id == asset.id))
    result = row.one()

    print(f"[DB INSERT] Asset saved: {result.name} (type={result.type}, "
          f"lat={result.latitude}, lon={result.longitude}, circle_range_km={result.circle_range_km})")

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
        "circle_range_km": result.circle_range_km,
        "bearing_deg": result.bearing_deg,
        "fov_deg": result.fov_deg,
        "color": result.color,
        "ip_address": result.ip_address,
        "tcp_port": result.tcp_port,
        "connection_status": result.connection_status,
        "health_status": result.health_status,
    }

    # Operator tactical map merges position updates in real-time
    await manager.broadcast({"type": "asset_position_update", "data": payload})
    # Triggers a full reload on the operator map for new assets
    await manager.broadcast({"type": "asset_created", "data": payload})

    # Invalidate DF resolver cache if this is or could be a DF asset
    from app.services.df_resolver import df_resolver
    df_resolver.invalidate_asset(asset_id=result.id, name=result.name)

    return result


async def get_asset(asset_id: uuid.UUID, db: AsyncSession):
    row = await db.execute(_asset_projection().where(Asset.id == asset_id))
    result = row.one_or_none()
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found",
        )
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
    norm_type = _normalize_asset_type(data.type)
    if norm_type == "APU":
        # On edit, connection fields missing from the request keep their stored values.
        class _Merged:
            name = data.name
            ip_address = data.ip_address if "ip_address" in data.model_fields_set else asset.ip_address
            port = data.port if "port" in data.model_fields_set else asset.port
            device_code = getattr(data, "device_code", None) if "device_code" in data.model_fields_set else asset.device_code
        await _ensure_apu_unique(_Merged, db, exclude_id=asset_id)
    tcp_port = getattr(data, "tcp_port", None)
    circle_range_km = getattr(data, "circle_range_km", None)
    range_m = getattr(data, "range_m", None)

    if circle_range_km is not None and circle_range_km > 0 and range_m is None:
        range_m = round(circle_range_km * 1000.0, 2)
    elif range_m is not None and range_m > 0 and circle_range_km is None:
        circle_range_km = round(range_m / 1000.0, 3)

    # Validate active port uniqueness for Radar assets
    if norm_type == "RADAR" and tcp_port is not None and getattr(data, "status", "ACTIVE") == "ACTIVE":
        existing = await db.execute(
            select(Asset).where(
                Asset.id != asset_id,
                func.upper(Asset.type) == "RADAR",
                func.upper(Asset.status) == "ACTIVE",
                Asset.tcp_port == tcp_port,
            )
        )
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"TCP port {tcp_port} is already assigned to another active Radar asset",
            )

    asset.name = data.name
    asset.type = norm_type
    asset.status = data.status
    asset.icon = getattr(data, "icon", None)
    asset.color = getattr(data, "color", None)
    asset.frequency = data.frequency
    if norm_type == "APU":
        # An APU's connection settings (IP/port, baud rate in signal_source, COM port in
        # device_code, unit id) are only changed when the request actually carries them.
        # Overwriting them with "missing" used to wipe a dual-axis APU on every edit.
        for field in ("signal_source", "ip_address", "port", "operator_id"):
            if field in data.model_fields_set:
                setattr(asset, field, getattr(data, field, None))
    else:
        asset.signal_source = data.signal_source
        asset.ip_address = getattr(data, "ip_address", None)
        asset.port = getattr(data, "port", None)
        asset.operator_id = getattr(data, "operator_id", None)
    asset.tcp_port = tcp_port
    if circle_range_km is not None:
        asset.circle_range_km = circle_range_km
    if range_m is not None:
        asset.range_m = range_m
    if norm_type != "APU" or "device_code" in data.model_fields_set:
        asset.device_code = getattr(data, "device_code", None)
    # Older clients do not send the APU axis fields; keep the stored values then.
    if "apu_connection_type" in data.model_fields_set:
        asset.apu_connection_type = data.apu_connection_type
    if "apu_el_port" in data.model_fields_set:
        asset.apu_el_port = data.apu_el_port
    if "apu_range_factor" in data.model_fields_set:
        asset.apu_range_factor = data.apu_range_factor

    asset.location = WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326)

    # An HPM is mounted on an APU (its signal_source holds the APU id) and has no
    # location of its own: moving the APU moves the HPMs on it.
    if norm_type == "APU":
        await db.execute(
            update(Asset)
            .where(func.upper(Asset.type) == "HPM", Asset.signal_source == str(asset_id))
            .values(location=WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326))
        )

    asset.height_m = data.height_m
    asset.bearing_deg = data.bearing_deg
    # An APU's field of view (the wedge drawn on the map) is only changed when sent.
    if norm_type != "APU" or "fov_deg" in data.model_fields_set:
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
                "circle_range_km": result.circle_range_km,
                "bearing_deg": result.bearing_deg,
                "fov_deg": result.fov_deg,
                "color": result.color,
                "ip_address": result.ip_address,
                "tcp_port": result.tcp_port,
                "connection_status": result.connection_status,
                "health_status": result.health_status,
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

    # An HPM is mounted on its APU; deleting the APU underneath it would leave the HPM
    # with nothing to aim it, so the operator must remove or re-mount the HPM first.
    if (asset.type or "").upper() == "APU":
        mounted = (
            await db.execute(
                select(Asset.name).where(
                    func.upper(Asset.type) == "HPM", Asset.signal_source == str(asset_id)
                )
            )
        ).scalars().all()
        if mounted:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This APU has an HPM mounted on it (" + ", ".join(mounted)
                + "). Remove the HPM or mount it on another APU first.",
            )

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
