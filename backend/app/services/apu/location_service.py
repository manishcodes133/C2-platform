
from sqlalchemy import text

# Replace this import with the module where your project defines AsyncSessionLocal.
from app.database import AsyncSessionLocal


async def df_aliases(system_id: str | None) -> list[str]:
    """Every name one DF station goes by: what the UI shows (the asset name, e.g. "DF2")
    and what readings are stored under (the network node id, e.g. "DF-002")."""
    if not system_id:
        return []
    sid = str(system_id).strip()
    query = text("""
        SELECT p.network_node_id, a.name
        FROM public.direction_finder_profiles p
        JOIN public.assets a ON a.id = p.asset_id
        WHERE p.network_node_id = :sid OR a.name = :sid
        LIMIT 1
    """)
    async with AsyncSessionLocal() as session:
        row = (await session.execute(query, {"sid": sid})).mappings().first()
    names = {sid}
    if row:
        names |= {str(v) for v in (row["network_node_id"], row["name"]) if v}
    return sorted(names)


async def get_df_location(system_id: str) -> tuple[float, float]:
    """
    Get the DF station's coordinates.

    `system_id` may be the DF asset name ("DF2") or its network node id ("DF-002").
    The configured DF asset location is used when there is one; otherwise the latest
    stored reading for that station.

    Returns:
        (latitude, longitude)
    """
    asset_query = text("""
        SELECT ST_Y(a.location::geometry) AS latitude, ST_X(a.location::geometry) AS longitude
        FROM public.direction_finder_profiles p
        JOIN public.assets a ON a.id = p.asset_id
        WHERE (p.network_node_id = :sid OR a.name = :sid)
          AND a.location IS NOT NULL
        LIMIT 1
    """)
    reading_query = text("""
        SELECT latitude, longitude
        FROM public.df_readings
        WHERE system_id = ANY(CAST(:ids AS text[]))
          AND latitude IS NOT NULL
          AND longitude IS NOT NULL
        ORDER BY timestamp DESC
        LIMIT 1
    """)

    sid = str(system_id).strip()
    async with AsyncSessionLocal() as session:
        row = (await session.execute(asset_query, {"sid": sid})).mappings().first()
    if row is None:
        ids = await df_aliases(sid)
        async with AsyncSessionLocal() as session:
            row = (await session.execute(reading_query, {"ids": ids or [sid]})).mappings().first()

    if row is None:
        raise ValueError(
            f"No DF location found for '{system_id}'. Check that a Direction Finder asset "
            "with this name or network node id has a location."
        )

    return float(row["latitude"]), float(row["longitude"])


async def is_dual_axis_apu(apu_id: str) -> bool:
    """True when the APU asset is configured as dual-axis (azimuth + elevation)."""
    import uuid as _uuid

    try:
        _uuid.UUID(str(apu_id))
    except ValueError:
        return False  # not an asset id, so not a dual-axis asset

    query = text("""
        SELECT apu_connection_type
        FROM public.assets
        WHERE id = CAST(:apu_id AS uuid)
        LIMIT 1
    """)

    async with AsyncSessionLocal() as session:
        result = await session.execute(query, {"apu_id": str(apu_id)})
        row = result.mappings().first()

    return bool(row) and (row["apu_connection_type"] or "").upper() == "DUAL"


async def get_target_reading_context(target_id: str, system_id: str | None = None) -> dict:
    """Latest stored reading for a target: its DOA and the geometry in the raw packet.

    Returns {} when the target has no reading. Keys: doa, range_m, station_lat,
    station_lon (any may be None).
    """
    query = text("""
        SELECT doa_deg, raw_payload
        FROM public.df_readings
        WHERE raw_payload ->> 'target_id' = :target_id
          AND (CAST(:ids AS text[]) IS NULL OR system_id = ANY(CAST(:ids AS text[])))
        ORDER BY timestamp DESC
        LIMIT 1
    """)

    # The UI may say "DF2" while readings are stored under "DF-002": match either.
    ids = await df_aliases(system_id) if system_id else None

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            query,
            {"target_id": str(target_id), "ids": ids or None},
        )
        row = result.mappings().first()

    if row is None:
        return {}

    from app.services.apu.df_tracker import extract_reading_geometry

    payload = row["raw_payload"] or {}
    info = extract_reading_geometry({"raw_df_payload": payload.get("raw_df_payload") or payload})
    info["doa"] = row["doa_deg"]
    return info


async def get_df_circle_range_m(system_id: str | None) -> float | None:
    """The DF asset's Circle Range in metres (Admin > Assets), or None when not set.

    This is how far out the DF is configured to look, so it is the range to assume for a
    target whose own reading carries no distance.
    """
    if not system_id:
        return None
    query = text("""
        SELECT COALESCE(a.range_m, a.circle_range_km * 1000.0) AS range_m
        FROM public.direction_finder_profiles p
        JOIN public.assets a ON a.id = p.asset_id
        WHERE p.network_node_id = :sid OR a.name = :sid
        LIMIT 1
    """)
    async with AsyncSessionLocal() as session:
        row = (await session.execute(query, {"sid": str(system_id).strip()})).mappings().first()
    if row is None or row["range_m"] is None or float(row["range_m"]) <= 0:
        return None
    return float(row["range_m"])


async def get_df_orientation(system_id: str) -> float:
    """Heading offset (deg) to add to this DF's reported bearing to get a true bearing.

    0 when the DF already outputs TRUE_NORTH bearings (the default), so a correct
    true-north feed is never double-corrected.
    """
    query = text("""
        SELECT COALESCE(a.bearing_deg, p.heading_alignment_offset_deg, 0) AS offset_deg,
               COALESCE(p.bearing_output_reference, 'TRUE_NORTH') AS reference
        FROM public.direction_finder_profiles p
        JOIN public.assets a ON a.id = p.asset_id
        WHERE p.network_node_id = :system_id OR a.name = :system_id
        LIMIT 1
    """)

    async with AsyncSessionLocal() as session:
        result = await session.execute(query, {"system_id": str(system_id)})
        row = result.mappings().first()

    if row is None or str(row["reference"]).upper().replace(" ", "_") == "TRUE_NORTH":
        return 0.0
    return float(row["offset_deg"] or 0.0)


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
