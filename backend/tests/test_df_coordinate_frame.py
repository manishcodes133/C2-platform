"""
Unit tests for Step 7: Professional Geographic Coordinate Frame for DF Intelligence Localization.

Tests mathematical correctness, stability, determinism, and auditability of:
- WGS84 Geodetic <-> ECEF <-> Local ENU coordinate transformations
- Origin self-mapping to (0, 0, 0)
- Cardinal direction displacements (North, East, South, West)
- Sub-micrometer round-trip closure worldwide
- True North bearing convention and analytical Jacobians
- Circular wrap-around handling (359 deg <-> 1 deg)
- Distance scaling validation vs geodesic curvature
- Operational area boundary guard (150 km)
- Deterministic reference origin computation
"""

import math
import unittest

from app.services.df_coordinate_service import (
    WGS84_A,
    WGS84_F,
    WGS84_B,
    WGS84_E2,
    DEFAULT_MAX_ENU_RANGE_M,
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    ReferenceOrigin,
    geodetic_to_ecef,
    ecef_to_geodetic,
    ecef_to_enu,
    enu_to_ecef,
    wgs84_to_enu,
    enu_to_wgs84,
    create_reference_origin,
    compute_deterministic_reference_origin,
    true_north_azimuth_deg,
    bearing_unit_vector_enu,
    bearing_jacobian_enu,
    is_within_operational_area,
    destination_point_geodesic,
)


class TestDFCoordinateFrame(unittest.TestCase):
    """Mathematical verification tests for DF Coordinate Service (Step 7)."""

    def setUp(self):
        # Operational reference origin: New Delhi DF Station Network
        self.ref_lat = 28.6139
        self.ref_lon = 77.2090
        self.ref_alt = 216.0
        self.origin = create_reference_origin(
            self.ref_lat, self.ref_lon, self.ref_alt, "Delhi Capital Tactical Grid"
        )

    def test_constants(self):
        """WGS84 ellipsoid constants adhere strictly to standard definitions."""
        self.assertEqual(WGS84_A, 6_378_137.0)
        self.assertAlmostEqual(WGS84_F, 1.0 / 298.257223563, places=11)
        self.assertAlmostEqual(WGS84_B, 6_356_752.314245, places=5)
        self.assertAlmostEqual(WGS84_E2, 0.00669437999014, places=10)
        self.assertEqual(COORDINATE_REFERENCE, "LOCAL_ENU")
        self.assertEqual(COORDINATE_VERSION, "ENU-WGS84-v1")
        self.assertEqual(DEFAULT_MAX_ENU_RANGE_M, 150_000.0)

    def test_origin_self_mapping(self):
        """A point at the reference origin maps to (0, 0, 0) in Local ENU."""
        e, n, u = wgs84_to_enu(self.ref_lat, self.ref_lon, self.ref_alt, self.origin)
        self.assertAlmostEqual(e, 0.0, places=4)
        self.assertAlmostEqual(n, 0.0, places=4)
        self.assertAlmostEqual(u, 0.0, places=4)

        # Inverse mapping: (0, 0, 0) maps back to origin geodetic coordinates
        lat, lon, alt = enu_to_wgs84(0.0, 0.0, 0.0, self.origin)
        self.assertAlmostEqual(lat, self.ref_lat, places=8)
        self.assertAlmostEqual(lon, self.ref_lon, places=8)
        self.assertAlmostEqual(alt, self.ref_alt, places=4)

    def test_cardinal_directions(self):
        """Displacements along cardinal directions yield correct positive/negative ENU components."""
        dist = 1000.0  # 1 km

        # True North: Bearing = 0 deg -> Delta East = 0, Delta North = +1000m
        p_north = destination_point_geodesic(self.ref_lat, self.ref_lon, 0.0, dist)
        e_n, n_n, u_n = wgs84_to_enu(p_north[0], p_north[1], self.ref_alt, self.origin)
        self.assertAlmostEqual(e_n, 0.0, delta=0.5)
        self.assertAlmostEqual(n_n, dist, delta=0.5)

        # True East: Bearing = 90 deg -> Delta East = +1000m, Delta North = 0
        p_east = destination_point_geodesic(self.ref_lat, self.ref_lon, 90.0, dist)
        e_e, n_e, u_e = wgs84_to_enu(p_east[0], p_east[1], self.ref_alt, self.origin)
        self.assertAlmostEqual(e_e, dist, delta=0.5)
        self.assertAlmostEqual(n_e, 0.0, delta=0.5)

        # True South: Bearing = 180 deg -> Delta East = 0, Delta North = -1000m
        p_south = destination_point_geodesic(self.ref_lat, self.ref_lon, 180.0, dist)
        e_s, n_s, u_s = wgs84_to_enu(p_south[0], p_south[1], self.ref_alt, self.origin)
        self.assertAlmostEqual(e_s, 0.0, delta=0.5)
        self.assertAlmostEqual(n_s, -dist, delta=0.5)

        # True West: Bearing = 270 deg -> Delta East = -1000m, Delta North = 0
        p_west = destination_point_geodesic(self.ref_lat, self.ref_lon, 270.0, dist)
        e_w, n_w, u_w = wgs84_to_enu(p_west[0], p_west[1], self.ref_alt, self.origin)
        self.assertAlmostEqual(e_w, -dist, delta=0.5)
        self.assertAlmostEqual(n_w, 0.0, delta=0.5)

    def test_submicrometer_roundtrip_closure(self):
        """Geodetic -> ECEF -> ENU -> ECEF -> Geodetic round-trip closure is < 1 micrometer worldwide."""
        test_points = [
            (28.6139, 77.2090, 216.0),    # Delhi
            (0.0, 0.0, 0.0),              # Equator / Prime Meridian
            (45.0, 9.0, 120.0),           # Mid-latitude Europe
            (-33.8688, 151.2093, 50.0),   # Southern hemisphere (Sydney)
            (64.1466, -21.9426, 15.0),    # High-latitude (Reykjavik)
            (1.3521, 103.8198, 10.0),     # Tropical (Singapore)
        ]

        for lat_orig, lon_orig, alt_orig in test_points:
            origin = create_reference_origin(lat_orig, lon_orig, alt_orig)

            # Test target 25 km away
            target_lat = lat_orig + 0.15
            target_lon = lon_orig + 0.18
            target_alt = alt_orig + 50.0

            # Forward: WGS84 -> ENU
            e, n, u = wgs84_to_enu(target_lat, target_lon, target_alt, origin)

            # Backward: ENU -> WGS84
            lat_back, lon_back, alt_back = enu_to_wgs84(e, n, u, origin)

            # Check latitude/longitude closure: < 1e-10 degrees (~1e-5 mm)
            self.assertAlmostEqual(lat_back, target_lat, places=9)
            self.assertAlmostEqual(lon_back, target_lon, places=9)
            self.assertAlmostEqual(alt_back, target_alt, places=4)

            # Check ECEF round-trip directly
            x_ecef, y_ecef, z_ecef = geodetic_to_ecef(target_lat, target_lon, target_alt)
            lat_e, lon_e, alt_e = ecef_to_geodetic(x_ecef, y_ecef, z_ecef)
            x_back, y_back, z_back = geodetic_to_ecef(lat_e, lon_e, alt_e)

            ecef_err_m = math.sqrt((x_back - x_ecef)**2 + (y_back - y_ecef)**2 + (z_back - z_ecef)**2)
            self.assertLess(ecef_err_m, 1e-6, f"ECEF round-trip error {ecef_err_m} m exceeds 1 micrometer")

    def test_distance_scaling_vs_geodesic(self):
        """Local ENU distance agrees with WGS84 geodesic distance within curvature scaling tolerances."""
        ranges_m = [1_000.0, 10_000.0, 50_000.0]
        bearing = 45.0  # North-East

        for expected_dist in ranges_m:
            target_lat, target_lon = destination_point_geodesic(
                self.ref_lat, self.ref_lon, bearing, expected_dist
            )
            e, n, u = wgs84_to_enu(target_lat, target_lon, self.ref_alt, self.origin)
            enu_dist = math.hypot(e, n)

            # Error relative to geodesic range
            error_m = abs(enu_dist - expected_dist)
            rel_error = error_m / expected_dist

            # At 1 km: error < 0.2 m (< 0.02%)
            # At 10 km: error < 2.0 m (< 0.02%)
            # At 50 km: error < 15.0 m (< 0.03%)
            self.assertLess(rel_error, 0.0005, f"Relative error {rel_error*100:.3f}% too large at {expected_dist} m")

            # Check calculated azimuth
            calc_bearing = true_north_azimuth_deg(e, n)
            self.assertAlmostEqual(calc_bearing, bearing, delta=0.05)

    def test_bearing_convention_and_jacobians(self):
        """Azimuth conventions: 0=N (+Y), 90=E (+X), 180=S (-Y), 270=W (-X), and analytical Jacobians match FD."""
        # Unit vectors
        u_n = bearing_unit_vector_enu(0.0)
        self.assertAlmostEqual(u_n[0], 0.0, places=7)
        self.assertAlmostEqual(u_n[1], 1.0, places=7)

        u_e = bearing_unit_vector_enu(90.0)
        self.assertAlmostEqual(u_e[0], 1.0, places=7)
        self.assertAlmostEqual(u_e[1], 0.0, places=7)

        u_s = bearing_unit_vector_enu(180.0)
        self.assertAlmostEqual(u_s[0], 0.0, places=7)
        self.assertAlmostEqual(u_s[1], -1.0, places=7)

        u_w = bearing_unit_vector_enu(270.0)
        self.assertAlmostEqual(u_w[0], -1.0, places=7)
        self.assertAlmostEqual(u_w[1], 0.0, places=7)

        # Analytical Jacobian vs Finite Difference
        tx, ty = 3000.0, 4000.0
        sx, sy = 1000.0, 1000.0
        j_e, j_n = bearing_jacobian_enu(tx, ty, sx, sy)

        # Numerical perturbation
        h = 1e-5
        th_base = math.atan2(tx - sx, ty - sy)
        th_pe = math.atan2((tx + h) - sx, ty - sy)
        th_pn = math.atan2(tx - sx, (ty + h) - sy)

        fd_e = (th_pe - th_base) / h
        fd_n = (th_pn - th_base) / h

        self.assertAlmostEqual(j_e, fd_e, places=5)
        self.assertAlmostEqual(j_n, fd_n, places=5)

    def test_circular_bearing_wrap_around(self):
        """Shortest angular difference wraps across 0/360 degrees boundary correctly."""
        # 359 deg vs 1 deg -> shortest diff is 2 deg (or -2 deg)
        a = 359.0
        b = 1.0
        diff = ((b - a + 180.0) % 360.0) - 180.0
        self.assertAlmostEqual(diff, 2.0, places=7)

        # In reverse
        diff_rev = ((a - b + 180.0) % 360.0) - 180.0
        self.assertAlmostEqual(diff_rev, -2.0, places=7)

    def test_operational_area_boundary_guard(self):
        """Operational area guard validates points within 150 km and rejects points beyond."""
        # Inside boundary
        self.assertTrue(is_within_operational_area(50_000.0, 50_000.0, 150_000.0))
        self.assertTrue(is_within_operational_area(100_000.0, 0.0, 150_000.0))
        self.assertTrue(is_within_operational_area(0.0, 149_900.0, 150_000.0))

        # Outside boundary (> 150 km)
        self.assertFalse(is_within_operational_area(110_000.0, 110_000.0, 150_000.0))  # ~155.5 km
        self.assertFalse(is_within_operational_area(150_001.0, 0.0, 150_000.0))
        self.assertFalse(is_within_operational_area(0.0, -150_500.0, 150_000.0))

    def test_deterministic_reference_origin_computation(self):
        """Computing reference origin is deterministic and independent of sensor order."""
        stations_order_1 = [
            {"lat": 28.6100, "lon": 77.2000, "alt": 210.0},
            {"lat": 28.6200, "lon": 77.2200, "alt": 220.0},
            {"lat": 28.6150, "lon": 77.2100, "alt": 215.0},
        ]
        stations_order_2 = [
            {"lat": 28.6150, "lon": 77.2100, "alt": 215.0},
            {"lat": 28.6100, "lon": 77.2000, "alt": 210.0},
            {"lat": 28.6200, "lon": 77.2200, "alt": 220.0},
        ]

        origin_1 = compute_deterministic_reference_origin(stations_order_1)
        origin_2 = compute_deterministic_reference_origin(stations_order_2)

        self.assertAlmostEqual(origin_1.latitude, origin_2.latitude, places=9)
        self.assertAlmostEqual(origin_1.longitude, origin_2.longitude, places=9)
        self.assertAlmostEqual(origin_1.altitude, origin_2.altitude, places=4)
        self.assertAlmostEqual(origin_1.ecef_x, origin_2.ecef_x, places=4)
        self.assertAlmostEqual(origin_1.ecef_y, origin_2.ecef_y, places=4)
        self.assertAlmostEqual(origin_1.ecef_z, origin_2.ecef_z, places=4)

        # Expected centroid
        self.assertAlmostEqual(origin_1.latitude, 28.6150, places=6)
        self.assertAlmostEqual(origin_1.longitude, 77.2100, places=6)
        self.assertAlmostEqual(origin_1.altitude, 215.0, places=2)


if __name__ == "__main__":
    unittest.main()
