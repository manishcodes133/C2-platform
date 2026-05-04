from sqlalchemy import select, text
from app.models import Asset

VEHICLE_TYPES = [
    "VEHICLE_ARMORED",
    "VEHICLE_PATROL",
    "VEHICLE_TRUCK",
    "VEHICLE_MEDICAL",
    "VEHICLE_CONVOY",
]

# Mark vehicles offline if no update received for this many seconds
OFFLINE_THRESHOLD_SECONDS = 30

# How many minutes of history to return for the trail
HISTORY_RETENTION_MINUTES = 30


async def list_vehicles(db):
    q = select(Asset).where(Asset.type.in_(VEHICLE_TYPES))
    result = await db.execute(q)
    return result.scalars().all()


async def get_vehicle(asset_id, db):
    q = select(Asset).where(Asset.id == asset_id)
    result = await db.execute(q)
    return result.scalar_one()


async def get_live_vehicles(db):
    # Mark stale vehicles offline (fixed INTERVAL syntax — no string interpolation)
    await db.execute(text("""
        UPDATE asset_live_status
        SET online = FALSE
        WHERE online = TRUE
          AND last_seen < NOW() - INTERVAL '30 seconds'
    """))
    await db.commit()

    sql = text("""
        SELECT
            a.id          AS asset_id,
            a.name,
            a.type,
            ST_Y(s.location::geometry) AS lat,
            ST_X(s.location::geometry) AS lon,
            s.speed_kmh,
            s.heading_deg,
            s.battery_pct,
            s.ignition,
            s.online,
            s.last_seen
        FROM assets a
        JOIN asset_live_status s ON a.id = s.asset_id
        WHERE a.type LIKE 'VEHICLE_%'
        ORDER BY a.name
    """)
    result = await db.execute(sql)
    return result.mappings().all()


async def get_vehicle_history(asset_id, db):
    """
    Return up to 300 position records from the last 30 minutes,
    ordered oldest-first so the frontend can draw a chronological trail.
    """
    sql = text("""
        SELECT
            id,
            asset_id,
            speed_kmh,
            heading_deg,
            battery_pct,
            ignition,
            detected_at,
            ST_Y(location::geometry) AS latitude,
            ST_X(location::geometry) AS longitude
        FROM asset_positions
        WHERE asset_id = :asset_id
          AND detected_at >= NOW() - INTERVAL '30 minutes'
        ORDER BY detected_at ASC
        LIMIT 300
    """)
    result = await db.execute(sql, {"asset_id": str(asset_id)})
    return result.mappings().all()


async def get_vehicle_events(asset_id, db):
    sql = text("""
        SELECT *
        FROM asset_events
        WHERE asset_id = :asset_id
        ORDER BY created_at DESC
        LIMIT 100
    """)
    result = await db.execute(sql, {"asset_id": str(asset_id)})
    return result.mappings().all()
