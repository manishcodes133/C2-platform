from sqlalchemy import text

RADAR_CACHE1: dict[str, tuple[float, float]] = {}


async def load_radar_cache(session):
    global RADAR_CACHE1

    RADAR_CACHE1.clear()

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

    RADAR_CACHE1 = {
        row.name: (
            float(row.lat),
            float(row.lon),
        )
        for row in result
    }

    print("RADAR_CACHE1 =", RADAR_CACHE1) 
    # b = next(iter(RADAR_CACHE1))
    # print("111111111111111111",b)

def get_radar_origin(radar_id: str):
    print("LOOKUP1 =", radar_id)
    print("CACHE1 =", RADAR_CACHE1)
    return RADAR_CACHE1.get(radar_id)