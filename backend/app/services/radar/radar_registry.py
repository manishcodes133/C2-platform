"""
Radar Registry — in-memory cache of radar asset origins (lat, lon).

Loaded at startup from the assets table (type='RADAR', status='ACTIVE').
If a radar_id is not found in the cache, falls back to env-var defaults
(RADAR_BASE_LAT / RADAR_BASE_LON) so Cartesian → lat/lon conversion never
crashes even when radar assets haven't been registered in the DB yet.

Lookup priority:
  1. Exact name match  (e.g. "RADAR_1")
  2. Alias match       (e.g. "Radar Alpha" → RADAR_1)
  3. Env-var fallback  (RADAR_BASE_LAT / RADAR_BASE_LON)
"""
import os
import logging
from sqlalchemy import text

logger = logging.getLogger(__name__)

# ── In-memory cache: identifier (id, name, port) → (lat, lon) ───────────────
RADAR_CACHE1: dict[str, tuple[float, float]] = {}

# ── Env-var fallback (used when radar not in DB) ──────────────────────────────
_FALLBACK_LAT: float = float(os.getenv("RADAR_BASE_LAT", "12.9716"))
_FALLBACK_LON: float = float(os.getenv("RADAR_BASE_LON", "77.5946"))


async def load_radar_cache(session) -> None:
    """
    Load radar asset origins from the database into RADAR_CACHE1.
    Indexed by asset ID, asset name, and tcp_port.
    Call this at startup or asset change.
    """
    global RADAR_CACHE1

    RADAR_CACHE1.clear()

    try:
        result = await session.execute(
            text("""
                SELECT
                    id,
                    name,
                    tcp_port,
                    ST_Y(location::geometry) AS lat,
                    ST_X(location::geometry) AS lon
                FROM assets
                WHERE upper(type) = 'RADAR'
                  AND upper(status) = 'ACTIVE'
                  AND location IS NOT NULL
            """)
        )

        rows = result.fetchall()
        for row in rows:
            lat: float = float(row.lat)
            lon: float = float(row.lon)
            aid = str(row.id)
            name = str(row.name or "")
            port = str(row.tcp_port) if row.tcp_port is not None else ""

            RADAR_CACHE1[aid] = (lat, lon)
            if name:
                RADAR_CACHE1[name] = (lat, lon)
                RADAR_CACHE1[name.lower()] = (lat, lon)
            if port:
                RADAR_CACHE1[port] = (lat, lon)
                RADAR_CACHE1[f"RADAR_{port}"] = (lat, lon)

        print(f"[RADAR REGISTRY] Loaded {len(rows)} active radar origins into cache.")

    except Exception as exc:
        print(f"[RADAR REGISTRY] WARNING: Failed to load radar cache from DB: {exc}")
        print(f"[RADAR REGISTRY] Using fallback origin: lat={_FALLBACK_LAT}, lon={_FALLBACK_LON}")


def get_radar_origin(radar_id: str) -> tuple[float, float]:
    """
    Return (lat, lon) origin for a given radar_id, asset_name, or tcp_port.
    Never returns None — falls back to env-var configured origin.
    """
    if not radar_id:
        return (_FALLBACK_LAT, _FALLBACK_LON)

    # 1. Exact match (id, name, or port)
    if radar_id in RADAR_CACHE1:
        return RADAR_CACHE1[radar_id]

    # 2. Case-insensitive match
    lower_id = radar_id.lower()
    if lower_id in RADAR_CACHE1:
        return RADAR_CACHE1[lower_id]

    # 3. Env-var fallback — never crash
    logger.debug(
        "[RADAR REGISTRY] No DB origin for radar_id=%s — using fallback lat=%.4f lon=%.4f",
        radar_id, _FALLBACK_LAT, _FALLBACK_LON,
    )
    return (_FALLBACK_LAT, _FALLBACK_LON)