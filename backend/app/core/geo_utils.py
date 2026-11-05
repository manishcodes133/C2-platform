"""
Industrial-grade geospatial utilities for radar and sensor geolocation.
Supports direct binary WKB/EWKB unpacking without external C-library (Shapely) dependencies.
"""
import math
import re
import struct
import logging
from typing import Any, Optional, Tuple

logger = logging.getLogger(__name__)

M_PER_DEG_LAT = 111_320.0  # Approx meters per degree latitude at equator


def validate_coordinates(lat: Any, lon: Any) -> bool:
    """Validate latitude and longitude ranges and finiteness."""
    try:
        if lat is None or lon is None:
            return False
        f_lat = float(lat)
        f_lon = float(lon)
        if not (math.isfinite(f_lat) and math.isfinite(f_lon)):
            return False
        if not (-90.0 <= f_lat <= 90.0 and -180.0 <= f_lon <= 180.0):
            return False
        if abs(f_lat) < 0.000001 and abs(f_lon) < 0.000001:
            return False
        return True
    except (ValueError, TypeError):
        return False


def extract_lat_lon(source: Any) -> Tuple[Optional[float], Optional[float]]:
    """
    Extract authoritative (latitude, longitude) from an Asset, Geometry, WKBElement, WKT, or dict.
    Returns (lat, lon) as floats if valid, or (None, None).
    Never fabricates coordinates or silently returns default locations.
    """
    if source is None:
        return None, None

    # 1. Direct attribute inspection if source is an Asset or DTO
    if hasattr(source, "latitude") and hasattr(source, "longitude"):
        raw_lat = getattr(source, "latitude")
        raw_lon = getattr(source, "longitude")
        if validate_coordinates(raw_lat, raw_lon):
            return float(raw_lat), float(raw_lon)

    if hasattr(source, "lat") and hasattr(source, "lon"):
        raw_lat = getattr(source, "lat")
        raw_lon = getattr(source, "lon")
        if validate_coordinates(raw_lat, raw_lon):
            return float(raw_lat), float(raw_lon)

    # 2. Check for nested location field (e.g. Asset.location)
    loc = getattr(source, "location", source)
    if loc is None:
        return None, None

    # 3. Object with x and y attributes (e.g. Shapely Point, PostGIS point)
    # Note: In geospatial libraries, X is Longitude and Y is Latitude.
    if hasattr(loc, "x") and hasattr(loc, "y"):
        try:
            x_val = float(loc.x)
            y_val = float(loc.y)
            if validate_coordinates(y_val, x_val):
                return y_val, x_val
        except (ValueError, TypeError):
            pass

    # 4. GeoAlchemy2 WKBElement or raw bytes
    wkb_data = getattr(loc, "data", None)
    if wkb_data is not None or isinstance(loc, (bytes, bytearray)):
        raw = wkb_data if wkb_data is not None else loc
        raw_bytes: Optional[bytes] = None
        if isinstance(raw, str):
            try:
                raw_bytes = bytes.fromhex(raw)
            except Exception:
                raw_bytes = None
        elif isinstance(raw, (bytes, bytearray)):
            raw_bytes = bytes(raw)

        if raw_bytes and len(raw_bytes) >= 21:
            try:
                # Byte 0: Endianness (1 = little-endian '<', 0 = big-endian '>')
                byte_order = '<' if raw_bytes[0] == 1 else '>'
                geom_type = struct.unpack(byte_order + 'I', raw_bytes[1:5])[0]
                offset = 5
                # Check for EWKB SRID flag (0x20000000)
                if (geom_type & 0x20000000) != 0:
                    offset = 9  # Skip 4-byte SRID
                
                base_type = geom_type & 0x000000FF
                if base_type == 1 and len(raw_bytes) >= offset + 16:  # Point
                    # PostGIS stores Point as (X=Longitude, Y=Latitude)
                    lon, lat = struct.unpack(byte_order + 'dd', raw_bytes[offset:offset + 16])
                    if validate_coordinates(lat, lon):
                        return round(lat, 7), round(lon, 7)
            except Exception as e:
                logger.debug("WKB unpack failed: %s", e)

    # 5. WKT or GeoJSON string
    if isinstance(loc, str):
        # Match POINT(lon lat) or POINT (lon lat)
        m = re.search(r"POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)", loc, re.IGNORECASE)
        if m:
            try:
                lon = float(m.group(1))
                lat = float(m.group(2))
                if validate_coordinates(lat, lon):
                    return round(lat, 7), round(lon, 7)
            except (ValueError, TypeError):
                pass

    # 6. Dict format
    if isinstance(source, dict):
        lat = source.get("latitude") if source.get("latitude") is not None else source.get("lat")
        lon = source.get("longitude") if source.get("longitude") is not None else source.get("lon")
        if validate_coordinates(lat, lon):
            return float(lat), float(lon)

    # 7. Optional Shapely fallback if installed
    try:
        from geoalchemy2.shape import to_shape
        pt = to_shape(loc)
        lat = float(pt.y)
        lon = float(pt.x)
        if validate_coordinates(lat, lon):
            return round(lat, 7), round(lon, 7)
    except Exception:
        pass

    return None, None


def polar_to_geodesic(lat0: float, lon0: float, range_m: float, bearing_deg: float) -> Tuple[float, float]:
    """
    Computes geodesic destination point given radar origin (lat0, lon0),
    range in meters, and bearing in degrees clockwise from North.
    Uses spherical Earth model (WGS-84 mean radius R = 6,371,000 m).
    """
    if range_m <= 0:
        return round(lat0, 6), round(lon0, 6)
    R = 6371000.0
    d_div_r = range_m / R
    bearing_rad = math.radians(bearing_deg % 360.0)
    lat0_rad = math.radians(lat0)
    lon0_rad = math.radians(lon0)

    lat_rad = math.asin(
        math.sin(lat0_rad) * math.cos(d_div_r) +
        math.cos(lat0_rad) * math.sin(d_div_r) * math.cos(bearing_rad)
    )
    lon_rad = lon0_rad + math.atan2(
        math.sin(bearing_rad) * math.sin(d_div_r) * math.cos(lat0_rad),
        math.cos(d_div_r) - math.sin(lat0_rad) * math.sin(lat_rad)
    )
    lat = math.degrees(lat_rad)
    lon = (math.degrees(lon_rad) + 540.0) % 360.0 - 180.0
    return round(lat, 6), round(lon, 6)
