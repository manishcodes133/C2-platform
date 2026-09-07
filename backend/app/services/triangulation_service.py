from itertools import combinations
from math import radians, sin, cos, atan2, degrees
from datetime import datetime, timezone
import numpy as np

LAST_CENTROID = None

# =========================================================
# Latest DF bearings cache
# =========================================================

latest_bearings = {}

# =========================================================
# Config
# =========================================================

MIN_CROSS_ANGLE_DEG = 10
MAX_SIGNAL_AGE_SEC = 10


STALE_TIMEOUT_SEC = 2
# =========================================================
# Store normalized station data
# =========================================================

def update_station(data: dict):

    global latest_bearings

    if "system_id" not in data:
        return

    normalized = {
        "system_id": data["system_id"],
        "lat": data["lat"],
        "lon": data["lon"],
        "DOA": data["DOA"],
        "freq": data.get("freq"),
        "power": data.get("power"),
        "snr": data.get("snr"),
        "timestamp": data["timestamp"],
    }

    latest_bearings[data["system_id"]] = normalized

     # =====================================
    # REMOVE STALE STATIONS
    # =====================================

    # now = datetime.now(timezone.utc)

    # stale_keys = []

    # for sid, station in latest_bearings.items():

    #     try:

    #         ts = datetime.fromisoformat(
    #             station["timestamp"]
    #         )

    #         age = (now - ts).total_seconds()

    #         if age > STALE_TIMEOUT_SEC:
    #             stale_keys.append(sid)

    #     except Exception:
    #         stale_keys.append(sid)

    # for sid in stale_keys:
    #     del latest_bearings[sid]

    # print("📡 UPDATED STATIONS:")
    # print(latest_bearings)

    return latest_bearings


# =========================================================
# Timestamp validation
# =========================================================

# def is_recent(timestamp_str: str):

#     try:
#         ts = datetime.fromisoformat(
#             timestamp_str.replace("Z", "+00:00")
#         )

#         now = datetime.now(timezone.utc)

#         age = (now - ts).total_seconds()
#         # age = abs((now - ts).total_seconds())

#         return age <= MAX_SIGNAL_AGE_SEC

#     except Exception:
#         return False

def is_recent(timestamp_str: str):

    try:

        ts = datetime.fromisoformat(timestamp_str)

        now = datetime.now(timezone.utc)

        age = (now - ts).total_seconds()

        print("⏱ AGE:", age)

        return (
            age >= 0
            and age <= MAX_SIGNAL_AGE_SEC
        )

    except Exception as e:

        print("❌ TIMESTAMP ERROR:", e)

        return False


# =========================================================
# Bearing intersection
# =========================================================

# def intersect_bearings(a, b):

#     x1 = a["lon"]
#     y1 = a["lat"]

#     x2 = b["lon"]
#     y2 = b["lat"]

#     theta1 = radians(a["DOA"])
#     theta2 = radians(b["DOA"])

#     dx1 = sin(theta1)
#     dy1 = cos(theta1)

#     dx2 = sin(theta2)
#     dy2 = cos(theta2)

#     denominator = dx1 * dy2 - dy1 * dx2

#     # Parallel
#     if abs(denominator) < 1e-6:
#         return None

#     t = (
#         ((x2 - x1) * dy2)
#         - ((y2 - y1) * dx2)
#     ) / denominator

#     px = x1 + t * dx1
#     py = y1 + t * dy1

#     return {
#         "lat": py,
#         "lon": px,
#     }

def intersect_bearings(a, b):
    """
    Find intersection of two FORWARD bearing rays.

    Returns None if the mathematical intersection lies
    behind either station.
    """

    x1 = float(a["lon"])
    y1 = float(a["lat"])

    x2 = float(b["lon"])
    y2 = float(b["lat"])

    theta1 = radians(float(a["DOA"]))
    theta2 = radians(float(b["DOA"]))

    # Bearing:
    # 0   = North
    # 90  = East
    # 180 = South
    # 270 = West

    dx1 = sin(theta1)
    dy1 = cos(theta1)

    dx2 = sin(theta2)
    dy2 = cos(theta2)

    # Cross product of direction vectors
    denominator = dx1 * dy2 - dy1 * dx2

    # Nearly parallel
    if abs(denominator) < 1e-6:
        return None

    delta_x = x2 - x1
    delta_y = y2 - y1

    # Distance along bearing A to intersection
    t = (
        delta_x * dy2
        - delta_y * dx2
    ) / denominator

    # Distance along bearing B to intersection
    u = (
        delta_x * dy1
        - delta_y * dx1
    ) / denominator

    # IMPORTANT:
    # Both intersections must be in front of the stations.
    if t < 0 or u < 0:
        return None

    px = x1 + t * dx1
    py = y1 + t * dy1

    return {
        "lat": py,
        "lon": px,
        "distance_a": t,
        "distance_b": u,
    }

def centroid_changed(new_centroid):

    global LAST_CENTROID

    if LAST_CENTROID is None:

        LAST_CENTROID = new_centroid

        return True

    lat_diff = abs(
        LAST_CENTROID["lat"]
        - new_centroid["lat"]
    )

    lon_diff = abs(
        LAST_CENTROID["lon"]
        - new_centroid["lon"]
    )

    # ~50m threshold
    threshold = 0.0005

    changed = (
        lat_diff > threshold
        or lon_diff > threshold
    )

    if changed:

        LAST_CENTROID = new_centroid

    return changed


def triangulate_least_squares(stations):
    """
    Least-squares triangulation using all stations.
    """

    if len(stations) < 3:
        return None

    A = []
    b = []

    for s in stations:

        theta = radians(float(s["DOA"]))

        x = float(s["lon"])
        y = float(s["lat"])

        dx = sin(theta)
        dy = cos(theta)

        # Unit normal vector to bearing
        nx = -dy
        ny = dx

        A.append([nx, ny])

        b.append(nx * x + ny * y)

    A = np.asarray(A)
    b = np.asarray(b)

    solution, residuals, rank, singular = np.linalg.lstsq(
        A,
        b,
        rcond=None,
    )

    lon = float(solution[0])
    lat = float(solution[1])

    return {
        "lat": lat,
        "lon": lon,
        "residual": residuals.tolist(),
        "rank": int(rank),
    }
# =========================================================
# Main triangulation engine
# =========================================================

def triangulate():
    # latest_bearings = update_station()

    # print("CACHE BEFORE CLEANUP:", latest_bearings)

    now = datetime.now(timezone.utc)

    for sid in list(latest_bearings.keys()):
        station = latest_bearings[sid]

        try:
            ts = datetime.fromisoformat(station["timestamp"])

            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)

            age = (now - ts).total_seconds()

            # print(f"⏱ {sid} age = {age}")

            if age > STALE_TIMEOUT_SEC:
                # print(f"🗑 Removing stale station: {sid}")
                del latest_bearings[sid]

        except Exception as e:
            pass
            # print("❌ CLEANUP ERROR:", e)

    # print("CACHE AFTER CLEANUP:", latest_bearings)

    stations = list(latest_bearings.values())

    # print("📡 STATIONS COUNT:", len(stations))

    # ---------------------------------------------
    # Filter recent stations
    # ---------------------------------------------

    # stations = [
    #     s for s in stations
    #     if is_recent(s["timestamp"])
    # ]

    # latest_bearings.clear()

    # print(
    #     "📡 CLEAN ACTIVE STATIONS:",
    #     list(latest_bearings.keys())
    # )

    for s in stations:
        latest_bearings[s["system_id"]] = s

    # print(
    #     "📡 ACTIVE STATIONS:",
    #     [s["system_id"] for s in stations]
    # )

    # print("📡 VALID STATIONS:", stations)

    if len(stations) < 3:
        # print("❌ NOT ENOUGH STATIONS")
        return None

    intersections = []

    # # ---------------------------------------------
    # # Pairwise intersections
    # # ---------------------------------------------

    for a, b in combinations(stations, 2):

        print(
            "🔀 PAIR:",
            a["system_id"],
            b["system_id"]
        )

        angle_diff = abs(
            float(a["DOA"])
            - float(b["DOA"])
        )

        angle_diff = min(
            angle_diff,
            360 - angle_diff,
        )

        print("📐 ANGLE DIFF:", angle_diff)

        if angle_diff < MIN_CROSS_ANGLE_DEG:
            print("⚠️ PARALLEL SKIPPED")
            continue

        pt = intersect_bearings(a, b)

        if pt is None:
            print(
                f"❌ NO FORWARD INTERSECTION: "
                f"{a['system_id']} -> {b['system_id']}"
            )
            continue

        print(
            f"✅ FORWARD INTERSECTION: "
            f"{pt['lat']}, {pt['lon']}"
        )

        intersections.append(pt)

    # # ---------------------------------------------
    # # No intersections
    # # ---------------------------------------------

    if not intersections:
        print("❌ NO INTERSECTIONS")
        return None

    if len(intersections) < 2:
        print("❌ ONLY ONE VALID INTERSECTION")
        return None

    # best_point = triangulate_least_squares(stations)

    # if best_point is None:
    #     return None

    # centroid = {
    #     "lat": best_point["lat"],
    #     "lon": best_point["lon"],
    # }

    # intersections = [centroid]
        

    # ---------------------------------------------
    # Centroid
    # ---------------------------------------------

    centroid = {
        "lat": (
            sum(p["lat"] for p in intersections)
            / len(intersections)
        ),

        "lon": (
            sum(p["lon"] for p in intersections)
            / len(intersections)
        ),
    }

    print("🎯 CENTROID:", centroid)

    if not centroid_changed(centroid):

        print(
            "⚠️ CENTROID UNCHANGED - SKIPPING"
        )

        # return None

    # ---------------------------------------------
    # Ellipse
    # ---------------------------------------------

    lats = [p["lat"] for p in intersections]
    lons = [p["lon"] for p in intersections]

    lat_spread = max(lats) - min(lats)
    lon_spread = max(lons) - min(lons)

    major_axis_m = (
        max(lat_spread, lon_spread)
        * 111000
        * 1.8
    )

    minor_axis_m = (
        min(lat_spread, lon_spread)
        * 111000
        * 1.2
    )

    dx = lons[-1] - lons[0]
    dy = lats[-1] - lats[0]

    angle_deg = degrees(
        atan2(dy, dx)
    )

    # residuals = best_point["residual"]

    # if len(residuals) > 0:
    #     sigma = (residuals[0] / max(1, len(stations) - 2)) ** 0.5
    # else:
    #     sigma = 0.0

    result = {
        "type": "triangulation",

        "centroid": centroid,

        "intersections": intersections,

        "ellipse": {
            "major_axis_m": major_axis_m,
            "minor_axis_m": minor_axis_m,
            "angle_deg": angle_deg,
        },
        # "ellipse": {
        #     "major_axis_m": sigma * 111000 * 2,
        #     "minor_axis_m": sigma * 111000,
        #     "angle_deg": 0,
        # },

        "station_count": len(stations),

        "intersection_count": len(intersections),

        "stations": stations,
    }

    print("🎯 TRIANGULATION RESULT:")
    print(result)

    return result



# from itertools import combinations
# from math import radians, sin, cos, atan2, degrees
# from datetime import datetime, timezone

# LAST_CENTROID = None

# # =========================================================
# # Latest DF bearings cache
# # =========================================================

# latest_bearings = {}

# # =========================================================
# # Config
# # =========================================================

# MIN_CROSS_ANGLE_DEG = 10
# MAX_SIGNAL_AGE_SEC = 10


# STALE_TIMEOUT_SEC = 2
# # =========================================================
# # Store normalized station data
# # =========================================================

# def update_station(data: dict):

#     global latest_bearings

#     if "system_id" not in data:
#         return

#     normalized = {
#         "system_id": data["system_id"],
#         "lat": data["lat"],
#         "lon": data["lon"],
#         "DOA": data["DOA"],
#         "freq": data.get("freq"),
#         "power": data.get("power"),
#         "snr": data.get("snr"),
#         "timestamp": data["timestamp"],
#     }

#     latest_bearings[data["system_id"]] = normalized

#      # =====================================
#     # REMOVE STALE STATIONS
#     # =====================================

#     # now = datetime.now(timezone.utc)

#     # stale_keys = []

#     # for sid, station in latest_bearings.items():

#     #     try:

#     #         ts = datetime.fromisoformat(
#     #             station["timestamp"]
#     #         )

#     #         age = (now - ts).total_seconds()

#     #         if age > STALE_TIMEOUT_SEC:
#     #             stale_keys.append(sid)

#     #     except Exception:
#     #         stale_keys.append(sid)

#     # for sid in stale_keys:
#     #     del latest_bearings[sid]

#     print("📡 UPDATED STATIONS:")
#     print(latest_bearings)

#     return latest_bearings


# # =========================================================
# # Timestamp validation
# # =========================================================

# # def is_recent(timestamp_str: str):

# #     try:
# #         ts = datetime.fromisoformat(
# #             timestamp_str.replace("Z", "+00:00")
# #         )

# #         now = datetime.now(timezone.utc)

# #         age = (now - ts).total_seconds()
# #         # age = abs((now - ts).total_seconds())

# #         return age <= MAX_SIGNAL_AGE_SEC

# #     except Exception:
# #         return False

# def is_recent(timestamp_str: str):

#     try:

#         ts = datetime.fromisoformat(timestamp_str)

#         now = datetime.now(timezone.utc)

#         age = (now - ts).total_seconds()

#         print("⏱ AGE:", age)

#         return (
#             age >= 0
#             and age <= MAX_SIGNAL_AGE_SEC
#         )

#     except Exception as e:

#         print("❌ TIMESTAMP ERROR:", e)

#         return False


# # =========================================================
# # Bearing intersection
# # =========================================================

# def intersect_bearings(a, b):

#     x1 = a["lon"]
#     y1 = a["lat"]

#     x2 = b["lon"]
#     y2 = b["lat"]

#     theta1 = radians(a["DOA"])
#     theta2 = radians(b["DOA"])

#     dx1 = sin(theta1)
#     dy1 = cos(theta1)

#     dx2 = sin(theta2)
#     dy2 = cos(theta2)

#     denominator = dx1 * dy2 - dy1 * dx2

#     # Parallel
#     if abs(denominator) < 1e-6:
#         return None

#     t = (
#         ((x2 - x1) * dy2)
#         - ((y2 - y1) * dx2)
#     ) / denominator

#     px = x1 + t * dx1
#     py = y1 + t * dy1

#     return {
#         "lat": py,
#         "lon": px,
#     }

# def centroid_changed(new_centroid):

#     global LAST_CENTROID

#     if LAST_CENTROID is None:

#         LAST_CENTROID = new_centroid

#         return True

#     lat_diff = abs(
#         LAST_CENTROID["lat"]
#         - new_centroid["lat"]
#     )

#     lon_diff = abs(
#         LAST_CENTROID["lon"]
#         - new_centroid["lon"]
#     )

#     # ~50m threshold
#     threshold = 0.0005

#     changed = (
#         lat_diff > threshold
#         or lon_diff > threshold
#     )

#     if changed:

#         LAST_CENTROID = new_centroid

#     return changed
# # =========================================================
# # Main triangulation engine
# # =========================================================

# def triangulate():
#     # latest_bearings = update_station()

#     print("CACHE BEFORE CLEANUP:", latest_bearings)

#     now = datetime.now(timezone.utc)

#     for sid in list(latest_bearings.keys()):
#         station = latest_bearings[sid]

#         try:
#             ts = datetime.fromisoformat(station["timestamp"])

#             if ts.tzinfo is None:
#                 ts = ts.replace(tzinfo=timezone.utc)

#             age = (now - ts).total_seconds()

#             print(f"⏱ {sid} age = {age}")

#             if age > STALE_TIMEOUT_SEC:
#                 print(f"🗑 Removing stale station: {sid}")
#                 del latest_bearings[sid]

#         except Exception as e:
#             print("❌ CLEANUP ERROR:", e)

#     print("CACHE AFTER CLEANUP:", latest_bearings)

#     stations = list(latest_bearings.values())

#     print("📡 STATIONS COUNT:", len(stations))

#     # ---------------------------------------------
#     # Filter recent stations
#     # ---------------------------------------------

#     # stations = [
#     #     s for s in stations
#     #     if is_recent(s["timestamp"])
#     # ]

#     # latest_bearings.clear()

#     # print(
#     #     "📡 CLEAN ACTIVE STATIONS:",
#     #     list(latest_bearings.keys())
#     # )

#     for s in stations:
#         latest_bearings[s["system_id"]] = s

#     print(
#         "📡 ACTIVE STATIONS:",
#         [s["system_id"] for s in stations]
#     )

#     print("📡 VALID STATIONS:", stations)

#     if len(stations) < 3:
#         print("❌ NOT ENOUGH STATIONS")
#         return None

#     intersections = []

#     # ---------------------------------------------
#     # Pairwise intersections
#     # ---------------------------------------------

#     for a, b in combinations(stations, 2):

#         print(
#             "🔀 PAIR:",
#             a["system_id"],
#             b["system_id"]
#         )

#         angle_diff = abs(
#             float(a["DOA"])
#             - float(b["DOA"])
#         )

#         angle_diff = min(
#             angle_diff,
#             360 - angle_diff,
#         )

#         print("📐 ANGLE DIFF:", angle_diff)

#         if angle_diff < MIN_CROSS_ANGLE_DEG:
#             print("⚠️ PARALLEL SKIPPED")
#             continue

#         pt = intersect_bearings(a, b)

#         print("📍 INTERSECTION:", pt)

#         if pt:
#             intersections.append(pt)

#     # ---------------------------------------------
#     # No intersections
#     # ---------------------------------------------

#     if not intersections:
#         print("❌ NO INTERSECTIONS")
#         return None

#     # ---------------------------------------------
#     # Centroid
#     # ---------------------------------------------

#     centroid = {
#         "lat": (
#             sum(p["lat"] for p in intersections)
#             / len(intersections)
#         ),

#         "lon": (
#             sum(p["lon"] for p in intersections)
#             / len(intersections)
#         ),
#     }

#     print("🎯 CENTROID:", centroid)

#     # if not centroid_changed(centroid):

#     #     print(
#     #         "⚠️ CENTROID UNCHANGED - SKIPPING"
#     #     )

#     #     return None

#     # ---------------------------------------------
#     # Ellipse
#     # ---------------------------------------------

#     lats = [p["lat"] for p in intersections]
#     lons = [p["lon"] for p in intersections]

#     lat_spread = max(lats) - min(lats)
#     lon_spread = max(lons) - min(lons)

#     major_axis_m = (
#         max(lat_spread, lon_spread)
#         * 111000
#         * 1.8
#     )

#     minor_axis_m = (
#         min(lat_spread, lon_spread)
#         * 111000
#         * 1.2
#     )

#     dx = lons[-1] - lons[0]
#     dy = lats[-1] - lats[0]

#     angle_deg = degrees(
#         atan2(dy, dx)
#     )

#     result = {
#         "type": "triangulation",

#         "centroid": centroid,

#         "intersections": intersections,

#         "ellipse": {
#             "major_axis_m": major_axis_m,
#             "minor_axis_m": minor_axis_m,
#             "angle_deg": angle_deg,
#         },

#         "station_count": len(stations),

#         "intersection_count": len(intersections),

#         "stations": stations,
#     }

#     print("🎯 TRIANGULATION RESULT:")
#     print(result)

#     return result

