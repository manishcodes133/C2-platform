"""
DF Intelligence — Localization Diagnostic Heatmap Service
==========================================================
Computes an event-scoped localization consistency / relative estimation score
heatmap grid based on valid sensor coordinates and calibrated DOA measurements.

KEY MATHEMATICAL & ARCHITECTURAL PRINCIPLES:
1. Grounded in Localization Residual / Cost Function:
   - For a candidate position P = (E, N) in local ENU coordinates:
     predicted_azimuth_i = atan2(E - E_i, N - N_i)
     residual_i = shortest_angular_difference(predicted_azimuth_i, measured_doa_i)
     normalized_residual_i = residual_i / sigma_i
     cost(P) = sum_i [ w_i * rho(normalized_residual_i) ]
     where rho is the Huber loss function and w_i = 1 / sigma_i^2.
2. Localization Consistency Score:
   - S(P) = exp( -0.5 * (cost(P) - min_cost) / N_sensors )
   - Normalized to range [0.0, 1.0].
   - Terminology: LOCALIZATION CONSISTENCY / RELATIVE ESTIMATION SCORE.
   - NOT an arbitrary probability unless statistically calibrated.
3. Event-Scoped & Bounded:
   - Centered around authoritative estimate (or sensor cluster centroid).
   - Bounded to relevant local area (e.g. 12 km x 12 km, 25x25 grid = 625 points).
   - Fast, performant (< 10 ms execution time).
   - Safely returns UNAVAILABLE when < 2 valid sensors exist.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import math
from typing import Any, Sequence

from app.services.df_coordinate_service import (
    ReferenceOrigin,
    create_reference_origin,
    wgs84_to_enu,
    enu_to_wgs84,
    predicted_azimuth_rad,
    shortest_angular_difference_rad,
)

HEATMAP_ALGORITHM_VERSION: str = "HEATMAP-AOA-COST-v1"
DEFAULT_HUBER_K: float = 1.5
DEFAULT_GRID_DIMENSION: int = 25  # 25x25 grid points
DEFAULT_SPAN_METERS: float = 12_000.0  # 12 km grid span around center


@dataclass
class HeatmapGridPoint:
    latitude: float
    longitude: float
    score: float  # Normalized consistency in [0.0, 1.0]
    cost: float   # Raw Huber loss cost value


@dataclass
class HeatmapBounds:
    min_latitude: float
    max_latitude: float
    min_longitude: float
    max_longitude: float


@dataclass
class HeatmapBestRegion:
    latitude: float
    longitude: float
    score: float
    min_cost: float


@dataclass
class LocalizationHeatmapResult:
    status: str  # AVAILABLE, UNAVAILABLE
    reason: str | None = None
    method: str = "AOA RESIDUAL CONSISTENCY"
    algorithm_version: str = HEATMAP_ALGORITHM_VERSION
    generated_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    input_sensors: int = 0
    valid_measurements: int = 0
    center_latitude: float | None = None
    center_longitude: float | None = None
    grid_dimension: int = DEFAULT_GRID_DIMENSION
    bounds: HeatmapBounds | None = None
    best_region: HeatmapBestRegion | None = None
    points: list[HeatmapGridPoint] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "reason": self.reason,
            "method": self.method,
            "algorithm_version": self.algorithm_version,
            "generated_at": self.generated_at,
            "input_sensors": self.input_sensors,
            "valid_measurements": self.valid_measurements,
            "center_latitude": self.center_latitude,
            "center_longitude": self.center_longitude,
            "grid_dimension": self.grid_dimension,
            "bounds": asdict(self.bounds) if self.bounds else None,
            "best_region": asdict(self.best_region) if self.best_region else None,
            "points": [asdict(p) for p in self.points],
        }


def huber_loss(z: float, k: float = DEFAULT_HUBER_K) -> float:
    """Standard Huber robust loss function for normalized residual z."""
    abs_z = abs(z)
    if abs_z <= k:
        return 0.5 * z * z
    return k * (abs_z - 0.5 * k)


def compute_localization_heatmap(
    sensors: list[dict[str, Any]],
    center_lat: float | None = None,
    center_lon: float | None = None,
    grid_dimension: int = DEFAULT_GRID_DIMENSION,
    span_meters: float = DEFAULT_SPAN_METERS,
) -> LocalizationHeatmapResult:
    """
    Computes a localized, bounded AOA consistency heatmap grid.

    Parameters:
    - sensors: list of dicts with:
        'system_id': str,
        'lat': float,
        'lon': float,
        'doa' or 'calibrated_doa': float (degrees, 0-360),
        'doa_std': float (optional, default 1.5 deg),
        'quality': str (optional),
    - center_lat, center_lon: center of grid (if None, computed from sensor centroid)
    - grid_dimension: N for N x N grid (default 25)
    - span_meters: width/height of bounding box in meters (default 12 km)
    """
    # 1. Filter valid sensors
    valid_sensors: list[dict[str, Any]] = []
    for s in sensors:
        lat = s.get("lat") or s.get("latitude")
        lon = s.get("lon") or s.get("longitude")
        doa = s.get("calibrated_doa") if s.get("calibrated_doa") is not None else s.get("doa")
        q = str(s.get("measurement_quality") or s.get("quality") or "HIGH").upper()
        if q == "INVALID":
            continue
        if lat is not None and lon is not None and doa is not None:
            try:
                f_lat = float(lat)
                f_lon = float(lon)
                f_doa = float(doa) % 360.0
                f_std = max(float(s.get("doa_std") or 1.5), 0.2)
                valid_sensors.append({
                    "system_id": str(s.get("system_id") or s.get("sensor_id") or "UNKNOWN"),
                    "lat": f_lat,
                    "lon": f_lon,
                    "doa_rad": math.radians(f_doa),
                    "std_rad": math.radians(f_std),
                    "weight": 1.0 / (math.radians(f_std) ** 2),
                })
            except (ValueError, TypeError):
                continue

    input_count = len(sensors)
    valid_count = len(valid_sensors)

    if valid_count < 2:
        return LocalizationHeatmapResult(
            status="UNAVAILABLE",
            reason=f"Insufficient valid measurements (minimum 2 required, found {valid_count})",
            input_sensors=input_count,
            valid_measurements=valid_count,
        )

    # 2. Determine reference origin and center point
    if center_lat is None or center_lon is None:
        center_lat = sum(s["lat"] for s in valid_sensors) / valid_count
        center_lon = sum(s["lon"] for s in valid_sensors) / valid_count

    origin = create_reference_origin(center_lat, center_lon, 0.0)

    # Convert sensor coordinates to local ENU
    for s in valid_sensors:
        e, n, _ = wgs84_to_enu(s["lat"], s["lon"], 0.0, origin)
        s["east_m"] = e
        s["north_m"] = n

    # 3. Create regular 2D grid in local ENU
    half_span = span_meters / 2.0
    step = span_meters / max(grid_dimension - 1, 1)

    east_coords = [-half_span + i * step for i in range(grid_dimension)]
    north_coords = [-half_span + j * step for j in range(grid_dimension)]

    # Compute raw Huber-loss cost for each grid point
    grid_raw: list[tuple[float, float, float]] = []  # (e, n, cost)
    min_cost = float("inf")

    for n in north_coords:
        for e in east_coords:
            point_cost = 0.0
            for s in valid_sensors:
                de = e - s["east_m"]
                dn = n - s["north_m"]
                dist = math.hypot(de, dn)
                if dist < 1.0:
                    continue  # singularity guard
                pred_azimuth = math.atan2(de, dn)  # [ -pi, pi ]
                res = shortest_angular_difference_rad(pred_azimuth, s["doa_rad"])
                z = res / s["std_rad"]
                loss = huber_loss(z)
                point_cost += s["weight"] * loss

            point_cost_normalized = point_cost / max(valid_count, 1)
            grid_raw.append((e, n, point_cost_normalized))
            if point_cost_normalized < min_cost:
                min_cost = point_cost_normalized

    # 4. Convert cost into statistical consistency score S(P) in [0.0, 1.0]
    temperature = max(min_cost * 0.5, 1.0)
    grid_points: list[HeatmapGridPoint] = []
    best_lat = center_lat
    best_lon = center_lon
    best_score = 0.0

    min_lat = 90.0
    max_lat = -90.0
    min_lon = 180.0
    max_lon = -180.0

    for e, n, cost_val in grid_raw:
        delta_cost = max(cost_val - min_cost, 0.0)
        score = math.exp(-0.5 * delta_cost / temperature)
        score = max(0.0, min(1.0, score))

        lat_p, lon_p, _ = enu_to_wgs84(e, n, 0.0, origin)

        if lat_p < min_lat: min_lat = lat_p
        if lat_p > max_lat: max_lat = lat_p
        if lon_p < min_lon: min_lon = lon_p
        if lon_p > max_lon: max_lon = lon_p

        grid_points.append(
            HeatmapGridPoint(
                latitude=round(lat_p, 6),
                longitude=round(lon_p, 6),
                score=round(score, 4),
                cost=round(cost_val, 4),
            )
        )

        if score > best_score:
            best_score = score
            best_lat = lat_p
            best_lon = lon_p

    return LocalizationHeatmapResult(
        status="AVAILABLE",
        reason=None,
        method="AOA RESIDUAL CONSISTENCY",
        algorithm_version=HEATMAP_ALGORITHM_VERSION,
        input_sensors=input_count,
        valid_measurements=valid_count,
        center_latitude=round(center_lat, 6),
        center_longitude=round(center_lon, 6),
        grid_dimension=grid_dimension,
        bounds=HeatmapBounds(
            min_latitude=round(min_lat, 6),
            max_latitude=round(max_lat, 6),
            min_longitude=round(min_lon, 6),
            max_longitude=round(max_lon, 6),
        ),
        best_region=HeatmapBestRegion(
            latitude=round(best_lat, 6),
            longitude=round(best_lon, 6),
            score=round(best_score, 4),
            min_cost=round(min_cost, 4),
        ),
        points=grid_points,
    )
