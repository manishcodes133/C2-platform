"""
Unit Tests for DF Sensor Configuration and Raw Measurement Preservation
========================================================================
Validates Step 1 and Step 2 of DF Intelligence upgrade:
1. DF sensor creation, retrieval, and update.
2. Validation rules: lat, lon, orientation, orientation_reference enum, system_id uniqueness.
3. Inactive sensor lifecycle state.
4. Raw measurement preservation (audit, replay, doa_avg, doa_std, raw_payload).
5. DF Intelligence API endpoints.
"""

from datetime import datetime, timezone
import unittest
import uuid
from pydantic import ValidationError

import app.modules.vms.models  # Register all models for SQLAlchemy mappers
from app.database import AsyncSessionLocal, SessionLocal
from app.models import Asset, DirectionFinderProfile, DfReadings
from app.schemas import (
    DFSensorCreate,
    DFSensorUpdate,
    DFSensorRead,
    DFOrientationReference,
    DFSensorStatus,
    DFRawMeasurementRead,
)
from app.services.df_sensor_service import (
    create_sensor,
    get_sensor,
    list_sensors,
    update_sensor,
    list_raw_measurements,
)
from app.integrations.kafka.kafka_consumer import save_to_db


class TestDFSensorValidation(unittest.TestCase):
    """Schema-level validation unit tests."""

    def test_valid_sensor_schema(self):
        sensor = DFSensorCreate(
            system_id="Gurugram",
            name="Gurugram Sensor 1",
            latitude=12.7637,
            longitude=77.8653,
            altitude=650.0,
            orientation=45.0,
            orientation_reference=DFOrientationReference.TRUE_NORTH,
            status=DFSensorStatus.ACTIVE,
            calibration_version="v1",
        )
        self.assertEqual(sensor.system_id, "Gurugram")
        self.assertEqual(sensor.orientation_reference, DFOrientationReference.TRUE_NORTH)

    def test_invalid_latitude_raises_error(self):
        with self.assertRaises(ValidationError):
            DFSensorCreate(
                system_id="DF_InvalidLat",
                name="Invalid Lat",
                latitude=95.0,  # Invalid: > 90
                longitude=77.0,
                altitude=100.0,
                orientation=0.0,
            )

        with self.assertRaises(ValidationError):
            DFSensorCreate(
                system_id="DF_InvalidLat2",
                name="Invalid Lat 2",
                latitude=-91.0,  # Invalid: < -90
                longitude=77.0,
                altitude=100.0,
                orientation=0.0,
            )

    def test_invalid_longitude_raises_error(self):
        with self.assertRaises(ValidationError):
            DFSensorCreate(
                system_id="DF_InvalidLon",
                name="Invalid Lon",
                latitude=12.0,
                longitude=185.0,  # Invalid: > 180
                altitude=100.0,
                orientation=0.0,
            )

    def test_invalid_orientation_raises_error(self):
        with self.assertRaises(ValidationError):
            DFSensorCreate(
                system_id="DF_InvalidOrient",
                name="Invalid Orient",
                latitude=12.0,
                longitude=77.0,
                orientation=370.0,  # Invalid: > 360
            )

    def test_invalid_orientation_reference_raises_error(self):
        with self.assertRaises(ValidationError):
            DFSensorCreate(
                system_id="DF_InvalidRef",
                name="Invalid Ref",
                latitude=12.0,
                longitude=77.0,
                orientation_reference="RANDOM_NORTH",  # Invalid enum
            )


class TestDFSensorDatabaseOperations(unittest.IsolatedAsyncioTestCase):
    """Database CRUD operations for DF Sensors."""

    async def asyncSetUp(self):
        self.test_system_id = f"TEST_DF_{uuid.uuid4().hex[:8]}"
        self.test_sensor_name = f"Test DF {uuid.uuid4().hex[:8]}"

    async def asyncTearDown(self):
        # Cleanup test records
        async with AsyncSessionLocal() as session:
            sensor = await get_sensor(self.test_system_id, session)
            if sensor:
                from sqlalchemy import delete
                prof = (await session.execute(
                    DirectionFinderProfile.__table__.select().where(
                        DirectionFinderProfile.network_node_id == self.test_system_id
                    )
                )).first()
                if prof:
                    await session.execute(delete(DirectionFinderProfile).where(DirectionFinderProfile.id == prof.id))
                    await session.execute(delete(Asset).where(Asset.id == prof.asset_id))
                    await session.commit()

    async def test_create_retrieve_and_update_df_sensor(self):
        """Verify full lifecycle: create -> retrieve -> update -> status change."""
        async with AsyncSessionLocal() as session:
            # 1. Create sensor
            create_payload = DFSensorCreate(
                system_id=self.test_system_id,
                name=self.test_sensor_name,
                latitude=28.4595,
                longitude=77.0266,
                altitude=220.0,
                orientation=15.5,
                orientation_reference=DFOrientationReference.TRUE_NORTH,
                status=DFSensorStatus.ACTIVE,
                calibration_version="v1.0",
            )
            created = await create_sensor(create_payload, session)

            self.assertIsNotNone(created.id)
            self.assertEqual(created.system_id, self.test_system_id)
            self.assertEqual(created.name, self.test_sensor_name)
            self.assertAlmostEqual(created.latitude, 28.4595, places=3)
            self.assertAlmostEqual(created.longitude, 77.0266, places=3)
            self.assertEqual(created.altitude, 220.0)
            self.assertEqual(created.orientation, 15.5)
            self.assertEqual(created.orientation_reference, "TRUE_NORTH")
            self.assertEqual(created.status, "ACTIVE")
            self.assertEqual(created.calibration_version, "v1.0")

            # 2. Retrieve by system_id
            retrieved = await get_sensor(self.test_system_id, session)
            self.assertIsNotNone(retrieved)
            self.assertEqual(retrieved.id, created.id)
            self.assertAlmostEqual(retrieved.latitude, 28.4595, places=3)
            self.assertAlmostEqual(retrieved.longitude, 77.0266, places=3)

            # 3. Duplicate system_id rejection
            with self.assertRaises(ValueError):
                await create_sensor(create_payload, session)

            # 4. Update sensor (change position, orientation reference, set INACTIVE)
            update_payload = DFSensorUpdate(
                latitude=28.5000,
                orientation=90.0,
                orientation_reference=DFOrientationReference.SENSOR_BORESIGHT,
                status=DFSensorStatus.INACTIVE,
                calibration_version="v1.1",
            )
            updated = await update_sensor(self.test_system_id, update_payload, session)

            self.assertIsNotNone(updated)
            self.assertAlmostEqual(updated.latitude, 28.5000, places=3)
            self.assertEqual(updated.orientation, 90.0)
            self.assertEqual(updated.orientation_reference, "SENSOR_BORESIGHT")
            self.assertEqual(updated.status, "INACTIVE")
            self.assertEqual(updated.calibration_version, "v1.1")


class TestDFRawMeasurementPreservation(unittest.TestCase):
    """Verify raw DF measurements preserve original fields, doa_avg, doa_std, and payload."""

    def setUp(self):
        self.session = SessionLocal()
        self.test_system_id = f"RAW_SYS_{uuid.uuid4().hex[:8]}"
        self.asset_id = uuid.uuid4()
        self.profile_id = uuid.uuid4()

        # Create Asset and DirectionFinderProfile synchronously
        from geoalchemy2.elements import WKTElement
        asset = Asset(
            id=self.asset_id,
            name=f"Sensor_{self.test_system_id}",
            type="DIRECTION_FINDER",
            status="ACTIVE",
            location=WKTElement("POINT(77.5946 12.9716)", srid=4326),
            height_m=920.0,
            bearing_deg=0.0,
        )
        self.session.add(asset)

        profile = DirectionFinderProfile(
            id=self.profile_id,
            asset_id=self.asset_id,
            network_node_id=self.test_system_id,
            bearing_output_reference="TRUE_NORTH",
            calibration_profile_id="v1",
            rf_min_mhz=20.0,
            rf_max_mhz=6000.0,
        )
        self.session.add(profile)
        self.session.commit()

    def tearDown(self):
        # Cleanup
        try:
            self.session.query(DfReadings).filter_by(df_profile_id=self.profile_id).delete()
            self.session.query(DirectionFinderProfile).filter_by(id=self.profile_id).delete()
            self.session.query(Asset).filter_by(id=self.asset_id).delete()
            self.session.commit()
        finally:
            self.session.close()

    def test_raw_measurement_preservation_fields(self):
        """Verify save_to_db persists doa_avg, doa_std, raw_payload, and preserves coordinates."""
        raw_data = {
            "system_id": self.test_system_id,
            "network_node_id": self.test_system_id,
            "id": 99001,
            "status": "ACTIVE",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "freq": 421.8,
            "bw": 167.4,
            "power": -72.0,
            "snr": 29.0,
            "doa": 359.0,
            "doa_avg": 357.0,
            "doa_std": 1.2,
            "latitude": 12.9716,
            "longitude": 77.5946,
        }

        result = save_to_db(raw_data)
        self.assertIsNotNone(result)

        # Query reading from DB
        reading = self.session.query(DfReadings).filter_by(df_profile_id=self.profile_id).first()
        self.assertIsNotNone(reading)
        self.assertEqual(reading.system_id, self.test_system_id)
        self.assertAlmostEqual(reading.frequency_mhz, 421.8, places=1)
        self.assertAlmostEqual(reading.bandwidth_khz, 167.4, places=1)
        self.assertAlmostEqual(reading.power_dbm, -72.0, places=1)
        self.assertAlmostEqual(reading.snr_db, 29.0, places=1)
        self.assertAlmostEqual(reading.doa_deg, 359.0, places=1)
        self.assertAlmostEqual(reading.doa_avg, 357.0, places=1)
        self.assertAlmostEqual(reading.doa_std, 1.2, places=1)
        self.assertAlmostEqual(reading.latitude, 12.9716, places=3)
        self.assertAlmostEqual(reading.longitude, 77.5946, places=3)
        self.assertIsNotNone(reading.raw_payload)
        self.assertEqual(reading.raw_payload.get("doa_avg"), 357.0)
        self.assertEqual(reading.raw_payload.get("power"), -72.0)


class TestDFIntelligenceApiEndpoints(unittest.IsolatedAsyncioTestCase):
    """API endpoint integration tests using httpx.AsyncClient."""

    async def asyncSetUp(self):
        import httpx
        from app.main import app
        from app.database import engine
        from app.routers.df_intelligence_router import df_read_perm, df_write_perm

        # Dispose pooled connections to avoid event loop conflicts across test cases
        await engine.dispose()

        # Mock permission dependency for test runner
        app.dependency_overrides[df_read_perm] = lambda: {"role": "OPERATOR"}
        app.dependency_overrides[df_write_perm] = lambda: {"role": "ADMIN"}
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

    async def asyncTearDown(self):
        from app.main import app
        from app.database import engine
        app.dependency_overrides.clear()
        await self.client.aclose()
        await engine.dispose()

    async def test_sensors_endpoint_get(self):
        res = await self.client.get("/df-intelligence/sensors")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

    async def test_measurements_endpoint_get(self):
        res = await self.client.get("/df-intelligence/measurements?limit=10")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

    async def test_sensor_creation_api_validation_error(self):
        """Invalid latitude should return 422 or 400."""
        res = await self.client.post("/df-intelligence/sensors", json={
            "system_id": "TEST_INVALID",
            "name": "Invalid",
            "latitude": 999.0,  # Invalid
            "longitude": 77.0,
            "altitude": 100.0,
            "orientation": 0.0,
            "orientation_reference": "TRUE_NORTH",
            "status": "ACTIVE",
            "calibration_version": "v1",
        })
        self.assertIn(res.status_code, (400, 422))

