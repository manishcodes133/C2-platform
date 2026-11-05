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


def calculate_apu_doa(
    df_lat: float,
    df_lon: float,
    apu_lat: float,
    apu_lon: float,
    df_doa: float,
) -> float:
    """Convert the DF bearing into a bearing from the APU to the 10 km point."""

    target_lat, target_lon = destination_point(
        latitude=df_lat,
        longitude=df_lon,
        bearing_deg=df_doa % 360,
        distance_m=10_000,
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