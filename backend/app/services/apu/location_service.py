
from sqlalchemy import text

# Replace this import with the module where your project defines AsyncSessionLocal.
from app.database import AsyncSessionLocal


async def get_df_location(system_id: str) -> tuple[float, float]:
    """
    Get the latest available DF coordinates from df_readings.

    Returns:
        (latitude, longitude)
    """
    query = text("""
        SELECT latitude, longitude
        FROM public.df_readings
        WHERE system_id = :system_id
          AND latitude IS NOT NULL
          AND longitude IS NOT NULL
        ORDER BY timestamp DESC
        LIMIT 1
    """)

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            query,
            {"system_id": str(system_id)},
        )
        row = result.mappings().first()

    if row is None:
        raise ValueError(
            f"No DF location found for system_id={system_id}"
        )

    return float(row["latitude"]), float(row["longitude"])


async def get_apu_location(apu_id: str) -> tuple[float, float]:
    """
    Get the APU coordinates from assets.location using its UUID.

    Returns:
        (latitude, longitude)
    """
    query = text("""
        SELECT
            ST_Y(location::geometry) AS latitude,
            ST_X(location::geometry) AS longitude
        FROM public.assets
        WHERE id = CAST(:apu_id AS uuid)
          AND location IS NOT NULL
        LIMIT 1
    """)

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            query,
            {"apu_id": str(apu_id)},
        )
        row = result.mappings().first()

    if row is None:
        raise ValueError(
            f"No APU location found for apu_id={apu_id}"
        )

    return float(row["latitude"]), float(row["longitude"])
