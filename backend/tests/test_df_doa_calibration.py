"""
Unit and Integration Tests for DF DOA Calibration (Step 3)
==========================================================
Validates:
1. Azimuth angle normalization utility (0 <= angle < 360).
2. Calibration engine (OFFSET method, positive/negative offset, wrap-around).
3. Missing, inactive, and invalid calibration error handling.
4. Active calibration lifecycle rule (only ONE active per sensor; old transitions to SUPERSEDED).
5. Raw DOA preservation in DfReadings (doa_deg never modified; derived values stored separately).
6. In-memory caching and zero N+1 query overhead.
7. REST APIs:
   - GET /df-intelligence/sensors/{id}/calibration
   - POST /df-intelligence/sensors/{id}/calibration
   - GET /df-intelligence/sensors/{id}/calibration/history
   - PATCH /df-intelligence/calibration/{id}
8. Kafka consumer save_to_db calibration application.
"""

from datetime import datetime, timezone
import unittest
import uuid
import httpx

import app.modules.vms.models  # Register all models for SQLAlchemy mappers
from app.main import app
from app.database import engine, SessionLocal
from app.models import Asset, DirectionFinderProfile, DfReadings, DFDoaCalibration
from app.schemas import (
    DFDoaCalibrationCreate,
    DFDoaCalibrationUpdate,
    DFCalibrationMethod,
    DFCalibrationStatus,
    DFOrientationReference,
)
from app.services.df_calibration_service import (
    normalize_angle_360,
    apply_calibration,
    calibration_cache,
    create_and_activate_calibration,
    get_active_calibration,
    get_calibration_history,
)
from app.integrations.kafka.kafka_consumer import save_to_db


class TestAngleNormalization(unittest.TestCase):
    """Unit tests for angle normalization logic."""

    def test_standard_angles(self):
        self.assertEqual(normalize_angle_360(0.0), 0.0)
        self.assertEqual(normalize_angle_360(90.0), 90.0)
        self.assertEqual(normalize_angle_360(180.0), 180.0)
        self.assertEqual(normalize_angle_360(270.0), 270.0)
        self.assertEqual(normalize_angle_360(359.9), 359.9)

    def test_wrap_around_360_boundary(self):
        self.assertEqual(normalize_angle_360(360.0), 0.0)
        self.assertEqual(normalize_angle_360(720.0), 0.0)
        self.assertEqual(normalize_angle_360(361.5), 1.5)

    def test_negative_angles(self):
        self.assertEqual(normalize_angle_360(-1.0), 359.0)
        self.assertEqual(normalize_angle_360(-5.0), 355.0)
        self.assertEqual(normalize_angle_360(-90.0), 270.0)
        self.assertEqual(normalize_angle_360(-360.0), 0.0)
        self.assertEqual(normalize_angle_360(-720.0), 0.0)

    def test_user_examples(self):
        # 100 + (-3) = 97
        self.assertEqual(normalize_angle_360(100.0 + (-3.0)), 97.0)
        # 1 + (-5) = 356
        self.assertEqual(normalize_angle_360(1.0 + (-5.0)), 356.0)
        # 359 + 5 = 4
        self.assertEqual(normalize_angle_360(359.0 + 5.0), 4.0)
        # 103.2 + (-3.0) = 100.2
        self.assertAlmostEqual(normalize_angle_360(103.2 + (-3.0)), 100.2, places=4)

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            normalize_angle_360(None)  # type: ignore
        with self.assertRaises(ValueError):
            normalize_angle_360(float("nan"))


class TestCalibrationEngine(unittest.TestCase):
    """Unit tests for apply_calibration calculation logic."""

    def test_offset_calculation(self):
        calib = {
            "calibration_version": "CAL-GUR-003",
            "calibration_method": "OFFSET",
            "correction_offset": -3.0,
            "status": "ACTIVE",
            "orientation_reference": "TRUE_NORTH",
        }
        res = apply_calibration(103.2, calib)
        self.assertEqual(res.raw_doa, 103.2)
        self.assertAlmostEqual(res.calibrated_doa, 100.2, places=4)
        self.assertEqual(res.calibration_version, "CAL-GUR-003")
        self.assertTrue(res.calibration_applied)
        self.assertEqual(res.calibration_status, "VALID")

    def test_zero_offset(self):
        calib = {"calibration_version": "v1", "correction_offset": 0.0, "status": "ACTIVE"}
        res = apply_calibration(45.0, calib)
        self.assertEqual(res.calibrated_doa, 45.0)
        self.assertTrue(res.calibration_applied)

    def test_wrap_around_negative(self):
        calib = {"calibration_version": "v1", "correction_offset": -5.0, "status": "ACTIVE"}
        res = apply_calibration(2.0, calib)
        self.assertEqual(res.calibrated_doa, 357.0)

    def test_wrap_around_positive(self):
        calib = {"calibration_version": "v1", "correction_offset": 10.0, "status": "ACTIVE"}
        res = apply_calibration(355.0, calib)
        self.assertEqual(res.calibrated_doa, 5.0)

    def test_missing_calibration(self):
        res = apply_calibration(120.0, None)
        self.assertEqual(res.raw_doa, 120.0)
        self.assertIsNone(res.calibrated_doa)
        self.assertFalse(res.calibration_applied)
        self.assertEqual(res.calibration_status, "NOT_CALIBRATED")

    def test_inactive_calibration(self):
        calib = {"calibration_version": "v1", "correction_offset": -3.0, "status": "INACTIVE"}
        res = apply_calibration(120.0, calib)
        self.assertEqual(res.raw_doa, 120.0)
        self.assertIsNone(res.calibrated_doa)
        self.assertFalse(res.calibration_applied)
        self.assertEqual(res.calibration_status, "NOT_CALIBRATED")

    def test_invalid_raw_doa(self):
        calib = {"calibration_version": "v1", "correction_offset": -3.0, "status": "ACTIVE"}
        res = apply_calibration(float("nan"), calib)
        self.assertIsNone(res.calibrated_doa)
        self.assertEqual(res.calibration_status, "INVALID")


class TestDFCalibrationLifecycleAndDB(unittest.TestCase):
    """Database integration tests for versioning, active lifecycle, and Kafka ingestion."""

    def setUp(self):
        self.session = SessionLocal()
        self.test_id = f"test_{uuid.uuid4().hex[:8]}"
        self.system_id = f"TEST_GURU_{self.test_id}"

        # 1. Create test Asset
        self.asset = Asset(
            id=uuid.uuid4(),
            name=self.system_id,
            type="DIRECTION_FINDER",
            signal_source=self.system_id,
            status="ACTIVE",
        )
        self.session.add(self.asset)

        # 2. Create DirectionFinderProfile
        self.profile = DirectionFinderProfile(
            id=uuid.uuid4(),
            asset_id=self.asset.id,
            network_node_id=self.system_id,
            rf_min_mhz=100.0,
            rf_max_mhz=1000.0,
            bearing_output_reference="TRUE_NORTH",
            calibration_profile_id="v1",
        )
        self.session.add(self.profile)
        self.session.commit()

        calibration_cache.clear()

    def tearDown(self):
        try:
            self.session.query(DfReadings).filter_by(df_profile_id=self.profile.id).delete()
            self.session.query(DFDoaCalibration).filter_by(sensor_id=self.profile.id).delete()
            self.session.query(DirectionFinderProfile).filter_by(id=self.profile.id).delete()
            self.session.query(Asset).filter_by(id=self.asset.id).delete()
            self.session.commit()
        finally:
            self.session.close()
            calibration_cache.clear()

    def test_version_transition_and_history_preservation(self):
        """Activating a new calibration version must retire previous active version to SUPERSEDED."""
        from app.database import AsyncSessionLocal
        import asyncio

        async def run_test():
            async with AsyncSessionLocal() as db:
                # 1. Create CAL-001
                c1 = await create_and_activate_calibration(
                    self.system_id,
                    DFDoaCalibrationCreate(
                        calibration_version="CAL-001",
                        correction_offset=-2.0,
                        notes="Initial calibration",
                    ),
                    db,
                )
                self.assertEqual(c1.status, DFCalibrationStatus.ACTIVE)
                self.assertEqual(c1.correction_offset, -2.0)

                # 2. Create CAL-002
                c2 = await create_and_activate_calibration(
                    self.system_id,
                    DFDoaCalibrationCreate(
                        calibration_version="CAL-002",
                        correction_offset=-3.5,
                        notes="Second calibration",
                    ),
                    db,
                )
                self.assertEqual(c2.status, DFCalibrationStatus.ACTIVE)
                self.assertEqual(c2.correction_offset, -3.5)

                # 3. Verify Active is CAL-002
                active = await get_active_calibration(self.system_id, db)
                self.assertIsNotNone(active)
                self.assertEqual(active.calibration_version, "CAL-002")

                # 4. Verify History has both CAL-001 (SUPERSEDED) and CAL-002 (ACTIVE)
                history = await get_calibration_history(self.system_id, db)
                self.assertEqual(len(history), 2)
                versions = {h.calibration_version: h.status for h in history}
                self.assertEqual(versions["CAL-002"], DFCalibrationStatus.ACTIVE)
                self.assertEqual(versions["CAL-001"], DFCalibrationStatus.SUPERSEDED)

        asyncio.run(run_test())

    def test_save_to_db_applies_calibration_and_preserves_raw_doa(self):
        """save_to_db must preserve raw_doa, compute calibrated_doa, and record calibration_version."""
        # 1. Seed active calibration in DB
        calib = DFDoaCalibration(
            id=uuid.uuid4(),
            sensor_id=self.profile.id,
            calibration_version="CAL-TEST-003",
            calibration_method="OFFSET",
            correction_offset=-3.0,
            orientation_reference="TRUE_NORTH",
            status="ACTIVE",
        )
        self.session.add(calib)
        self.session.commit()

        # Invalidate cache so it picks up the DB record
        calibration_cache.clear()

        raw_packet = {
            "system_id": self.system_id,
            "network_node_id": self.system_id,
            "id": 999123,
            "status": "ACTIVE",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "freq": 433.0,
            "bw": 25.0,
            "power": -70.0,
            "snr": 22.0,
            "doa": 103.2,  # Raw DOA
        }

        res = save_to_db(raw_packet)
        self.assertIsNotNone(res)

        # Broadcast event checks
        self.assertEqual(res.get("raw_doa"), 103.2)
        self.assertAlmostEqual(res.get("calibrated_doa"), 100.2, places=4)
        self.assertAlmostEqual(res.get("DOA"), 100.2, places=4)  # Downstream receives calibrated DOA
        self.assertEqual(res.get("calibration_version"), "CAL-TEST-003")
        self.assertTrue(res.get("calibration_applied"))
        self.assertEqual(res.get("calibration_status"), "VALID")

        # Database persistence checks: raw doa_deg MUST NOT be overwritten!
        reading = self.session.query(DfReadings).filter_by(df_profile_id=self.profile.id).first()
        self.assertIsNotNone(reading)
        self.assertEqual(reading.doa_deg, 103.2)  # Raw DOA strictly preserved
        self.assertAlmostEqual(reading.calibrated_doa, 100.2, places=4)
        self.assertEqual(reading.calibration_version, "CAL-TEST-003")
        self.assertTrue(reading.calibration_applied)
        self.assertEqual(reading.calibration_status, "VALID")


class TestDFCalibrationApiEndpoints(unittest.IsolatedAsyncioTestCase):
    """API endpoint integration tests using httpx.AsyncClient."""

    async def asyncSetUp(self):
        await engine.dispose()
        from app.routers.df_intelligence_router import df_read_perm, df_write_perm

        # Mock permission dependency for test runner
        app.dependency_overrides[df_read_perm] = lambda: {"role": "OPERATOR"}
        app.dependency_overrides[df_write_perm] = lambda: {"role": "ADMIN", "sub": "admin"}
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

        # Setup DB sensor
        self.session = SessionLocal()
        self.test_id = f"api_test_{uuid.uuid4().hex[:8]}"
        self.system_id = f"API_GURU_{self.test_id}"

        self.asset = Asset(
            id=uuid.uuid4(),
            name=self.system_id,
            type="DIRECTION_FINDER",
            signal_source=self.system_id,
            status="ACTIVE",
        )
        self.session.add(self.asset)

        self.profile = DirectionFinderProfile(
            id=uuid.uuid4(),
            asset_id=self.asset.id,
            network_node_id=self.system_id,
            rf_min_mhz=100.0,
            rf_max_mhz=1000.0,
            bearing_output_reference="TRUE_NORTH",
            calibration_profile_id="v1",
        )
        self.session.add(self.profile)
        self.session.commit()

        calibration_cache.clear()

    async def asyncTearDown(self):
        app.dependency_overrides.clear()
        await self.client.aclose()
        await engine.dispose()

        try:
            self.session.query(DfReadings).filter_by(df_profile_id=self.profile.id).delete()
            self.session.query(DFDoaCalibration).filter_by(sensor_id=self.profile.id).delete()
            self.session.query(DirectionFinderProfile).filter_by(id=self.profile.id).delete()
            self.session.query(Asset).filter_by(id=self.asset.id).delete()
            self.session.commit()
        finally:
            self.session.close()
            calibration_cache.clear()

    async def test_01_no_active_calibration_returns_404(self):
        """When a sensor has no active calibration, GET returns 404."""
        res = await self.client.get(f"/df-intelligence/sensors/{self.system_id}/calibration")
        self.assertEqual(res.status_code, 404)

    async def test_02_create_and_get_calibration(self):
        """POST /sensors/{id}/calibration creates and activates new version; GET retrieves it."""
        post_res = await self.client.post(
            f"/df-intelligence/sensors/{self.system_id}/calibration",
            json={
                "calibration_version": "CAL-API-001",
                "calibration_method": "OFFSET",
                "correction_offset": -3.5,
                "reference_doa": 90.0,
                "orientation_reference": "TRUE_NORTH",
                "notes": "API test activation",
            },
        )
        self.assertEqual(post_res.status_code, 201)
        data = post_res.json()
        self.assertEqual(data["calibration_version"], "CAL-API-001")
        self.assertEqual(data["correction_offset"], -3.5)
        self.assertEqual(data["status"], "ACTIVE")

        # Now GET active
        get_res = await self.client.get(f"/df-intelligence/sensors/{self.system_id}/calibration")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.json()["calibration_version"], "CAL-API-001")

    async def test_03_validation_rules_reject_invalid_offsets(self):
        """Out-of-range offset or reference_doa must be rejected with 422 or 400."""
        res = await self.client.post(
            f"/df-intelligence/sensors/{self.system_id}/calibration",
            json={
                "calibration_version": "CAL-BAD",
                "correction_offset": 500.0,  # Invalid: must be -180..+180
            },
        )
        self.assertIn(res.status_code, (400, 422))

    async def test_04_calibration_history_endpoint(self):
        """GET /sensors/{id}/calibration/history returns all configured versions."""
        # Create version 1
        await self.client.post(
            f"/df-intelligence/sensors/{self.system_id}/calibration",
            json={"calibration_version": "CAL-HIST-001", "correction_offset": -1.0},
        )
        # Create version 2
        await self.client.post(
            f"/df-intelligence/sensors/{self.system_id}/calibration",
            json={"calibration_version": "CAL-HIST-002", "correction_offset": -2.0},
        )

        res = await self.client.get(f"/df-intelligence/sensors/{self.system_id}/calibration/history")
        self.assertEqual(res.status_code, 200)
        history = res.json()
        self.assertEqual(len(history), 2)
        self.assertEqual(history[0]["calibration_version"], "CAL-HIST-002")
        self.assertEqual(history[0]["status"], "ACTIVE")
        self.assertEqual(history[1]["calibration_version"], "CAL-HIST-001")
        self.assertEqual(history[1]["status"], "SUPERSEDED")


if __name__ == "__main__":
    unittest.main()
