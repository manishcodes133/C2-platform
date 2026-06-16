from sqlalchemy import text

RADAR_CACHE: dict[str, tuple[float, float]] = {}


async def load_radar_cache(session):
    global RADAR_CACHE

    result = await session.execute(
        text("""
            SELECT
                name,
                ST_Y(location::geometry) AS lat,
                ST_X(location::geometry) AS lon
            FROM assets
            WHERE type = 'RADAR'
              AND status = 'ACTIVE'
        """)
    )

    RADAR_CACHE = {
        row.name.upper(): (
            float(row.lat),
            float(row.lon),
        )
        for row in result
    }
    
    print("RADAR_CACHE =", RADAR_CACHE) 

def get_radar_origin(radar_id: str):
    print("2222222222222222", radar_id)
    return RADAR_CACHE.get(radar_id.upper())