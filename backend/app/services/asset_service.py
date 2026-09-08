import uuid
from fastapi import HTTPException, status
from app.schemas import AssetCreate, AssetUpdate

from sqlalchemy import select, func, delete, case
from sqlalchemy.ext.asyncio import AsyncSession
from geoalchemy2.elements import WKTElement
from geoalchemy2 import Geometry
from app.models import Asset, DirectionFinderProfile, JammerProfile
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
            case(
                (Asset.type == "DIRECTION_FINDER", func.coalesce(Asset.name, DirectionFinderProfile.network_node_id, Asset.signal_source)),
                else_=Asset.signal_source
            ).label("signal_source"),
            Asset.frequency.label("frequency"),
            Asset.ip_address.label("ip_address"),
            Asset.port.label("port"),
            Asset.operator_id.label("operator_id"),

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
        signal_source=data.signal_source,
        frequency=data.frequency,
        ip_address=getattr(data, "ip_address", None),
        port=getattr(data, "port", None),
        operator_id=getattr(data, "operator_id", None),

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
    asset.signal_source = data.signal_source
    asset.frequency = data.frequency
    asset.ip_address = getattr(data, "ip_address", None)
    asset.port = getattr(data, "port", None)
    asset.operator_id = getattr(data, "operator_id", None)

    asset.location = WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326)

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

async def get_asset_count(db):
    result = await db.execute(
        select(func.count(Asset.id))
    )
    return result.scalar() or 0


def resolve_df_asset_identity_sync(system_id: str | None, session=None) -> tuple[str, str | None]:
    """
    Synchronously resolves incoming DF system identifier to:
    (canonical_operator_facing_name, technical_network_node_id).

    Resolution Order:
    1. Look up DirectionFinderProfile where network_node_id == raw_id.
       If found, fetch linked Asset. If asset.name exists, return (asset.name, profile.network_node_id).
    2. Look up Asset where Asset.name == raw_id (Direction Finder assets).
       If found, fetch linked profile.network_node_id. Return (asset.name, profile.network_node_id).
    3. Fallback: if no match found (e.g. "999"), log warning and return (raw_id, raw_id).
    """
    if not system_id:
        return ("UNKNOWN", None)

    raw_id = str(system_id).strip()
    should_close = False
    if session is None:
        from app.database_sync import SessionLocal
        session = SessionLocal()
        should_close = True

    try:
        # 1. Match by network_node_id (e.g. "11" -> profile -> "Guru1")
        profile = (
            session.query(DirectionFinderProfile)
            .filter_by(network_node_id=raw_id)
            .first()
        )
        if profile and profile.asset_id:
            asset = session.query(Asset).filter(Asset.id == profile.asset_id).first()
            if asset and asset.name:
                return (asset.name, profile.network_node_id or raw_id)

        # 2. Match by Asset.name (e.g. "Guru1" -> "Guru1", node "11")
        asset = (
            session.query(Asset)
            .filter(Asset.name == raw_id)
            .first()
        )
        if asset:
            profile = (
                session.query(DirectionFinderProfile)
                .filter(DirectionFinderProfile.asset_id == asset.id)
                .first()
            )
            node_id = profile.network_node_id if (profile and profile.network_node_id) else raw_id
            return (asset.name or raw_id, node_id)

        from app.logging_config import logger
        logger.warning(f"No configured Direction Finder asset found for identifier: {raw_id}")
        return (raw_id, raw_id)
    except Exception as exc:
        from app.logging_config import logger
        logger.error(f"Error resolving DF asset identity sync for {raw_id}: {exc}")
        return (raw_id, raw_id)
    finally:
        if should_close:
            session.close()


async def resolve_df_asset_identity_async(system_id: str | None, db: AsyncSession | None = None) -> tuple[str, str | None]:
    """
    Asynchronously resolves incoming DF system identifier to:
    (canonical_operator_facing_name, technical_network_node_id).
    """
    if not system_id:
        return ("UNKNOWN", None)

    raw_id = str(system_id).strip()

    async def _resolve(session: AsyncSession) -> tuple[str, str | None]:
        # 1. Match by network_node_id
        profile_res = await session.execute(
            select(DirectionFinderProfile).where(DirectionFinderProfile.network_node_id == raw_id)
        )
        profile = profile_res.scalars().first()
        if profile and profile.asset_id:
            asset_res = await session.execute(
                select(Asset).where(Asset.id == profile.asset_id)
            )
            asset = asset_res.scalars().first()
            if asset and asset.name:
                return (asset.name, profile.network_node_id or raw_id)

        # 2. Match by Asset.name
        asset_res = await session.execute(
            select(Asset).where(Asset.name == raw_id)
        )
        asset = asset_res.scalars().first()
        if asset:
            prof_res = await session.execute(
                select(DirectionFinderProfile).where(DirectionFinderProfile.asset_id == asset.id)
            )
            prof = prof_res.scalars().first()
            node_id = prof.network_node_id if (prof and prof.network_node_id) else raw_id
            return (asset.name or raw_id, node_id)

        from app.logging_config import logger
        logger.warning(f"No configured Direction Finder asset found for identifier: {raw_id}")
        return (raw_id, raw_id)

    if db is not None:
        try:
            return await _resolve(db)
        except Exception as exc:
            from app.logging_config import logger
            logger.error(f"Error resolving DF asset identity async for {raw_id}: {exc}")
            return (raw_id, raw_id)

    from app.database import AsyncSessionLocal
    async with AsyncSessionLocal() as session:
        try:
            return await _resolve(session)
        except Exception as exc:
            from app.logging_config import logger
            logger.error(f"Error resolving DF asset identity async for {raw_id}: {exc}")
            return (raw_id, raw_id)


def resolve_df_asset_name(system_id: str | None) -> str | None:
    """Convenience helper returning just the canonical operator-facing name."""
    if not system_id:
        return None
    canonical_name, _ = resolve_df_asset_identity_sync(system_id)
    return canonical_name