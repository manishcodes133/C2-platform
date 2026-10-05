"""
Tracking Intelligence Service
• Ingests location updates
• Runs geo-fence checks
• Runs anomaly / alert rules
• Broadcasts via WebSocket
• Stores history
"""
import math
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select, func, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.websocket_manager import manager
from app.models_tracking import (
    GeoFence, TrackingAlert, TrackingEntity, TrackingHistory,
)
from app.schemas_tracking import TrackingUpdate


# ── Constants ─────────────────────────────────────────────────────────────────
OVERSPEED_KMH   = 100.0
JUMP_THRESHOLD_KM = 50.0   # sudden position jump
STALE_SECONDS   = 300      # entity considered offline after 5 min


def _dist_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Haversine distance in km."""
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return R * 2 * math.asin(math.sqrt(a))


async def _emit_alert(
    db: AsyncSession,
    entity_id: str,
    category: str,
    alert_type: str,
    severity: str,
    message: str,
) -> None:
    from app.services.alert_management_service import resolve_alert_severity
    module_name = "VEHICLE" if str(category).lower() == "vehicle" else category
    resolved_sev = await resolve_alert_severity(
        db=db,
        module_id=module_name,
        alert_type=alert_type,
        fallback_severity=severity,
    )
    alert = TrackingAlert(
        entity_id=entity_id,
        category=category,
        alert_type=alert_type,
        severity=resolved_sev,
        message=message,
    )
    db.add(alert)
    await manager.broadcast({
        "type":       "tracking_alert",
        "entity_id":  entity_id,
        "category":   category,
        "alert_type": alert_type,
        "severity":   resolved_sev,
        "message":    message,
        "time":       datetime.now(timezone.utc).isoformat(),
    })


async def ingest_update(update: TrackingUpdate, db: AsyncSession) -> dict[str, Any]:
    """
    Process one tracking update:
    1. Upsert entity state
    2. Append history row
    3. Run alert rules
    4. Broadcast to WS clients
    """
    now = datetime.now(timezone.utc)

    # ── 1. Upsert entity ──────────────────────────────────────────────────────
    result = await db.execute(
        select(TrackingEntity).where(TrackingEntity.entity_id == update.id)
    )
    entity = result.scalar_one_or_none()

    prev_lat = entity.lat if entity else None
    prev_lon = entity.lon if entity else None

    if entity is None:
        entity = TrackingEntity(
            entity_id=update.id,
            category=update.type,
            name=update.id,
            sub_type=update.extra.get("sub_type"),
        )
        db.add(entity)

    entity.lat       = update.lat
    entity.lon       = update.lon
    entity.speed     = update.speed
    entity.heading   = update.heading
    entity.altitude  = update.altitude
    entity.status    = update.status
    entity.sos_active = update.sos
    if update.battery is not None: entity.battery = update.battery
    if update.fuel    is not None: entity.fuel    = update.fuel
    entity.extra     = update.extra
    entity.last_seen = now

    # ── 2. History row ────────────────────────────────────────────────────────
    db.add(TrackingHistory(
        entity_id=update.id,
        category=update.type,
        lat=update.lat,
        lon=update.lon,
        speed=update.speed,
        heading=update.heading,
        status=update.status,
        recorded_at=now,
    ))

    # ── 3. Alert rules ────────────────────────────────────────────────────────
    # 3a. Overspeed
    if update.type == "vehicle" and update.speed > OVERSPEED_KMH:
        await _emit_alert(db, update.id, update.type, "OVERSPEED", "HIGH",
                          f"{update.id} overspeed: {update.speed:.0f} km/h")

    # 3b. SOS
    if update.sos:
        await _emit_alert(db, update.id, update.type, "SOS", "CRITICAL",
                          f"SOS activated by {update.id}")

    # 3c. Sudden position jump (anomaly)
    if prev_lat is not None and prev_lon is not None:
        jump = _dist_km(prev_lat, prev_lon, update.lat, update.lon)
        if jump > JUMP_THRESHOLD_KM:
            await _emit_alert(db, update.id, update.type, "POSITION_JUMP", "HIGH",
                              f"{update.id} sudden jump {jump:.1f} km")

    # 3d. Geo-fence checks
    fences_result = await db.execute(select(GeoFence).where(GeoFence.active == True))
    fences = fences_result.scalars().all()
    for fence in fences:
        dist = _dist_km(update.lat, update.lon, fence.lat, fence.lon)
        if dist < fence.radius_km:
            if fence.fence_type == "restricted":
                await _emit_alert(db, update.id, update.type, "GEOFENCE_BREACH", "CRITICAL",
                                  f"{update.id} entered restricted zone '{fence.name}'")
            elif fence.fence_type == "alert":
                await _emit_alert(db, update.id, update.type, "GEOFENCE_ALERT", "MEDIUM",
                                  f"{update.id} entered alert zone '{fence.name}'")

    await db.commit()

    # ── 4. Broadcast live position ────────────────────────────────────────────
    payload = {
        "type":      "tracking_update",
        "id":        update.id,
        "category":  update.type,
        "lat":       update.lat,
        "lon":       update.lon,
        "speed":     update.speed,
        "heading":   update.heading,
        "status":    update.status,
        "sos":       update.sos,
        "timestamp": now.isoformat(),
    }
    await manager.broadcast(payload)
    return payload


async def get_entity(entity_id: str, db: AsyncSession) -> TrackingEntity | None:
    result = await db.execute(
        select(TrackingEntity).where(TrackingEntity.entity_id == entity_id)
    )
    return result.scalar_one_or_none()


async def list_entities(
    db: AsyncSession,
    category: str | None = None,
    status: str | None = None,
    limit: int = 200,
) -> list[TrackingEntity]:
    q = select(TrackingEntity)
    if category: q = q.where(TrackingEntity.category == category)
    if status:   q = q.where(TrackingEntity.status   == status)
    q = q.order_by(desc(TrackingEntity.last_seen)).limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


async def get_history(
    entity_id: str,
    db: AsyncSession,
    limit: int = 500,
    since: datetime | None = None,
) -> list[TrackingHistory]:
    q = select(TrackingHistory).where(TrackingHistory.entity_id == entity_id)
    if since: q = q.where(TrackingHistory.recorded_at >= since)
    q = q.order_by(TrackingHistory.recorded_at.asc()).limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


async def get_analytics(db: AsyncSession) -> dict:
    entities = await list_entities(db, limit=10000)
    alerts_result = await db.execute(
        select(TrackingAlert).where(TrackingAlert.resolved == False)
    )
    alerts = list(alerts_result.scalars().all())

    by_cat: dict[str, int] = {}
    by_status: dict[str, int] = {}
    speeds: list[float] = []
    overspeed = 0
    sos = 0

    for e in entities:
        by_cat[e.category]  = by_cat.get(e.category, 0) + 1
        by_status[e.status] = by_status.get(e.status, 0) + 1
        if e.speed: speeds.append(e.speed)
        if e.speed and e.speed > OVERSPEED_KMH: overspeed += 1
        if e.sos_active: sos += 1

    critical = sum(1 for a in alerts if a.severity == "CRITICAL")

    return {
        "total_entities":  len(entities),
        "by_category":     by_cat,
        "by_status":       by_status,
        "active_count":    by_status.get("active", 0) + by_status.get("ACTIVE", 0),
        "sos_count":       sos,
        "alert_count":     len(alerts),
        "critical_alerts": critical,
        "avg_speed_kmh":   round(sum(speeds) / len(speeds), 1) if speeds else 0.0,
        "overspeed_count": overspeed,
    }


async def get_heatmap(db: AsyncSession, grid_deg: float = 0.01) -> list[dict]:
    """Return aggregated lat/lon buckets for heatmap rendering."""
    result = await db.execute(
        select(
            (func.floor(TrackingHistory.lat / grid_deg) * grid_deg).label("lat_bucket"),
            (func.floor(TrackingHistory.lon / grid_deg) * grid_deg).label("lon_bucket"),
            func.count(TrackingHistory.id).label("count"),
        ).group_by("lat_bucket", "lon_bucket")
        .order_by(desc("count"))
        .limit(500)
    )
    return [{"lat": r.lat_bucket, "lon": r.lon_bucket, "count": r.count} for r in result]
