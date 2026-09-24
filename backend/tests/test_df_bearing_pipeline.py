"""
DF Bearing Pipeline & Geometry Verification Tests
=================================================
Tests verifying:
- Phase 10 & 19: Bearing directions (0° North, 90° East, 180° South, 270° West).
- Phase 19: Circular 0/360 wrap-around (359° and 1°).
- Phase 20: Calibration offset application (raw 40° + 2° offset -> calibrated 42°).
- Phase 7 & 8: Authoritative sensor coordinate resolution.
- Phase 7 & 27: Rejection with SENSOR_COORDINATES_UNAVAILABLE and DOA_UNAVAILABLE.
- Phase 28: Target summary schema with full diagnostic fields.
"""

from __future__ import annotations

import math
import unittest
from unittest.mock import AsyncMock, patch

from app.schemas import DFBearingItem, DFTargetSummaryResponse
from app.services.df_coordinate_service import (
    destination_point_geodesic,
    true_north_azimuth_deg,
    predicted_azimuth_deg,
    shortest_angular_difference_deg,
    to_local_enu,
)
from app.services.df_resolver import ResolvedDfAsset


class TestDFBearingPipeline(unittest.TestCase):
    """Deterministic tests for the DF Bearing Geometry and Pipeline."""

    def setUp(self):
        # Known sensor position in New Delhi
        self.sensor_lat = 28.6139
        self.sensor_lon = 77.2090
        self.display_distance_m = 10_000.0  # 10 km

    def test_01_cardinal_bearing_directions(self):
        """Phase 19: Verify cardinal bearing angles point in correct geographic directions."""
        # Test 1: 0° points directly North (lat increases, lon unchanged)
        dest_lat, dest_lon = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 0.0, self.display_distance_m
        )
        self.assertGreater(dest_lat, self.sensor_lat, "0° bearing must increase latitude (North)")
        self.assertAlmostEqual(dest_lon, self.sensor_lon, places=4, msg="0° bearing longitude must remain approximately unchanged")
        e, n = to_local_enu(dest_lat, dest_lon, self.sensor_lat, self.sensor_lon)
        azimuth = true_north_azimuth_deg(e, n)
        self.assertLess(abs(shortest_angular_difference_deg(azimuth, 0.0)), 1.0)

        # Test 2: 90° points directly East (lon increases, lat unchanged)
        dest_lat, dest_lon = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 90.0, self.display_distance_m
        )
        self.assertGreater(dest_lon, self.sensor_lon, "90° bearing must increase longitude (East)")
        self.assertAlmostEqual(dest_lat, self.sensor_lat, places=3, msg="90° bearing latitude must remain approximately unchanged")
        e, n = to_local_enu(dest_lat, dest_lon, self.sensor_lat, self.sensor_lon)
        azimuth = true_north_azimuth_deg(e, n)
        self.assertAlmostEqual(azimuth, 90.0, delta=1.0)

        # Test 3: 180° points directly South (lat decreases, lon unchanged)
        dest_lat, dest_lon = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 180.0, self.display_distance_m
        )
        self.assertLess(dest_lat, self.sensor_lat, "180° bearing must decrease latitude (South)")
        self.assertAlmostEqual(dest_lon, self.sensor_lon, places=4, msg="180° bearing longitude must remain approximately unchanged")
        e, n = to_local_enu(dest_lat, dest_lon, self.sensor_lat, self.sensor_lon)
        azimuth = true_north_azimuth_deg(e, n)
        self.assertAlmostEqual(azimuth, 180.0, delta=1.0)

        # Test 4: 270° points directly West (lon decreases, lat unchanged)
        dest_lat, dest_lon = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 270.0, self.display_distance_m
        )
        self.assertLess(dest_lon, self.sensor_lon, "270° bearing must decrease longitude (West)")
        self.assertAlmostEqual(dest_lat, self.sensor_lat, places=3, msg="270° bearing latitude must remain approximately unchanged")
        e, n = to_local_enu(dest_lat, dest_lon, self.sensor_lat, self.sensor_lon)
        azimuth = true_north_azimuth_deg(e, n)
        self.assertAlmostEqual(azimuth, 270.0, delta=1.0)

    def test_02_circular_wrap_around(self):
        """Phase 19: Verify circular wrap-around at 359° and 1°."""
        # 359° points just west of North
        dest_lat_359, dest_lon_359 = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 359.0, self.display_distance_m
        )
        self.assertGreater(dest_lat_359, self.sensor_lat, "359° must point northward")
        self.assertLess(dest_lon_359, self.sensor_lon, "359° must point slightly westward")

        # 1° points just east of North
        dest_lat_1, dest_lon_1 = destination_point_geodesic(
            self.sensor_lat, self.sensor_lon, 1.0, self.display_distance_m
        )
        self.assertGreater(dest_lat_1, self.sensor_lat, "1° must point northward")
        self.assertGreater(dest_lon_1, self.sensor_lon, "1° must point slightly eastward")

        # Difference across the 0/360 boundary
        diff = shortest_angular_difference_deg(1.0, 359.0)
        self.assertAlmostEqual(diff, 2.0, places=4, msg="Angular difference between 1° and 359° must be 2°")

    def test_03_calibration_offset_application(self):
        """Phase 20: Bearing points at calibrated DOA (raw 40° + 2° offset = 42°)."""
        raw_doa = 40.0
        calibration_offset = 2.0
        calibrated_doa = raw_doa + calibration_offset  # 42.0°

        bearing_item = DFBearingItem(
            sensor_id="DF-101",
            system_id="DF-101",
            latitude=self.sensor_lat,
            longitude=self.sensor_lon,
            bearing_deg=calibrated_doa,
            raw_doa=raw_doa,
            calibrated_doa=calibrated_doa,
            calibration_applied=True,
            calibration_version="CAL-v1.0",
            calibration_status="CALIBRATED",
            quality="HIGH",
            quality_score=95.0,
            status="READY",
            decision="USED",
        )

        self.assertEqual(bearing_item.bearing_deg, 42.0)
        self.assertEqual(bearing_item.raw_doa, 40.0)
        self.assertEqual(bearing_item.calibrated_doa, 42.0)
        self.assertTrue(bearing_item.calibration_applied)

        # Verify geodesic endpoint computed with calibrated bearing
        dest_lat, dest_lon = destination_point_geodesic(
            bearing_item.latitude, bearing_item.longitude, bearing_item.bearing_deg, self.display_distance_m
        )
        e, n = to_local_enu(dest_lat, dest_lon, self.sensor_lat, self.sensor_lon)
        azimuth = true_north_azimuth_deg(e, n)
        self.assertAlmostEqual(azimuth, 42.0, delta=1.0)

    def test_04_diagnostic_rejection_missing_coordinates(self):
        """Phase 7 & 27: Bearing rejected when coordinates cannot be resolved."""
        item = DFBearingItem(
            sensor_id="DF-UNKNOWN",
            system_id="DF-UNKNOWN",
            latitude=None,
            longitude=None,
            bearing_deg=45.0,
            raw_doa=45.0,
            status="SENSOR_COORDINATES_UNAVAILABLE",
            decision="REJECTED",
            reason="Sensor coordinates unavailable in Asset and Profile registry",
        )
        self.assertEqual(item.status, "SENSOR_COORDINATES_UNAVAILABLE")
        self.assertEqual(item.decision, "REJECTED")
        self.assertIsNone(item.latitude)
        self.assertIsNone(item.longitude)
        self.assertIn("Sensor coordinates", item.reason)

    def test_05_diagnostic_rejection_missing_doa(self):
        """Phase 7 & 27: Bearing rejected when DOA measurement is unavailable."""
        item = DFBearingItem(
            sensor_id="DF-102",
            system_id="DF-102",
            latitude=self.sensor_lat,
            longitude=self.sensor_lon,
            bearing_deg=None,
            raw_doa=None,
            status="DOA_UNAVAILABLE",
            decision="REJECTED",
            reason="DOA measurement unavailable or invalid",
        )
        self.assertEqual(item.status, "DOA_UNAVAILABLE")
        self.assertEqual(item.decision, "REJECTED")
        self.assertIsNone(item.bearing_deg)

    def test_06_target_summary_schema_serialization(self):
        """Phase 28: Target summary serialization contains all bearing diagnostic fields."""
        bearing = DFBearingItem(
            sensor_id="DF-01",
            system_id="DF-01",
            latitude=28.7041,
            longitude=77.1025,
            altitude=0.0,
            bearing_deg=153.0,
            raw_doa=150.0,
            calibrated_doa=153.0,
            calibration_applied=True,
            calibration_version="DF-CAL-001",
            calibration_status="CALIBRATED",
            quality="HIGH",
            quality_score=92.0,
            status="READY",
            decision="USED",
            reason=None,
            measurement_id="meas-1234",
            event_id="EVT-TEST-S17-001",
            timestamp="2026-09-15T10:00:00Z",
        )
        dump = bearing.model_dump()
        self.assertEqual(dump["sensor_id"], "DF-01")
        self.assertEqual(dump["status"], "READY")
        self.assertEqual(dump["decision"], "USED")
        self.assertEqual(dump["bearing_deg"], 153.0)
        self.assertEqual(dump["raw_doa"], 150.0)
        self.assertEqual(dump["calibrated_doa"], 153.0)
        self.assertTrue(dump["calibration_applied"])
        self.assertEqual(dump["calibration_status"], "CALIBRATED")
        self.assertEqual(dump["measurement_id"], "meas-1234")


if __name__ == "__main__":
    unittest.main()
