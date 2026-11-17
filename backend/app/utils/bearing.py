import math


EARTH_RADIUS_M = 6_371_000


def destination_point(
    latitude: float,
    longitude: float,
    bearing_deg: float,
    distance_m: float = 10_000,
) -> tuple[float, float]:
    """Calculate a destination point using a starting coordinate and bearing."""

    lat1 = math.radians(latitude)
    lon1 = math.radians(longitude)
    bearing = math.radians(bearing_deg)

    angular_distance = distance_m / EARTH_RADIUS_M

    lat2 = math.asin(
        math.sin(lat1) * math.cos(angular_distance)
        + math.cos(lat1) * math.sin(angular_distance) * math.cos(bearing)
    )

    lon2 = lon1 + math.atan2(
        math.sin(bearing) * math.sin(angular_distance) * math.cos(lat1),
        math.cos(angular_distance)
        - math.sin(lat1) * math.sin(lat2),
    )

    return math.degrees(lat2), (
        math.degrees(lon2) + 540
    ) % 360 - 180


def calculate_bearing(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
) -> float:
    """Calculate the initial compass bearing from point 1 to point 2."""

    lat1_rad = math.radians(lat1)
    lat2_rad = math.radians(lat2)
    delta_lon = math.radians(lon2 - lon1)

    x = math.sin(delta_lon) * math.cos(lat2_rad)

    y = (
        math.cos(lat1_rad) * math.sin(lat2_rad)
        - math.sin(lat1_rad)
        * math.cos(lat2_rad)
        * math.cos(delta_lon)
    )

    return math.degrees(math.atan2(x, y)) % 360


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle (haversine) distance in metres between two coordinates."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def calculate_apu_doa(
    df_lat: float,
    df_lon: float,
    apu_lat: float,
    apu_lon: float,
    df_doa: float,
    range_m: float,
) -> float:
    """Convert the DF bearing into the bearing the APU must point at.

    The DF only measures a bearing, so the target is placed `range_m` away from
    the DF along that bearing and the APU bearing to that point is returned. The
    farther the DF and APU are apart (the baseline), the more `range_m` matters:
    the pointing error from a wrong range is roughly baseline / range radians.

    There is deliberately no default range: it comes from the reading, the operator or
    the DF asset's circle range, and the caller must say which.
    """
    if not range_m or range_m <= 0:
        raise ValueError("range_m must be a positive distance in metres")

    target_lat, target_lon = destination_point(
        latitude=df_lat,
        longitude=df_lon,
        bearing_deg=df_doa % 360,
        distance_m=range_m,
    )

    return round(
        calculate_bearing(
            apu_lat,
            apu_lon,
            target_lat,
            target_lon,
        ),
        2,
    )