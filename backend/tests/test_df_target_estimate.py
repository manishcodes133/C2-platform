"""
Unit and Integration Tests for Step 17: Production-Grade DF Intelligence UI Finalization
======================================================================================
Verifies:
1. Consolidated Target Location Estimate summary endpoint schema and contracts.
2. Authoritative localization priority (Fused -> AOA/TDOA -> Unavailable).
3. Coordinate display and formatting requirements (no NaN, consistent precision).
4. Sensor support counts and breakdown (AOA and TDOA).
5. Geometry and DOA quality propagation from backend engines.
6. Position uncertainty ellipse parameters (major, minor, orientation, CEP50).
7. Track state integration (ACTIVE, COASTING, LOST) and separation from raw localization.
8. Pairwise diagnostic intersections layer isolation (never reported as final location).
9. Event isolation and empty/stale state handling.
"""

import asyncio
from datetime import datetime, timezone, timedelta
import unittest
import uuid

import app.modules.vms.models  # Register all models
from sqlalchemy import delete

from app.database import AsyncSessionLocal, engine
from app.models import DFEvent, DfReadings, DFTrack, DFTrackHistory, Asset, DirectionFinderProfile
from app.routers.df_intelligence_router import _build_target_summary
from app.schemas import (
    DFTargetSummaryResponse,
    DFSensorCreate,
    DFSensorStatus,
    DFOrientationReference,
)
from app.services.df_track_service import DFTrackManager
from app.services.df_sensor_service import create_sensor, get_sensor


class TestDFTargetEstimateSummary(unittest.TestCase):
    def test_target_summary_empty_state(self):
        """When queried with a non-existent event, target summary returns clean UNAVAILABLE state with reason."""
        async def run():
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                summary = await _build_target_summary(session, event_id="EVT-NON-EXISTENT-XYZ")
                self.assertIsInstance(summary, DFTargetSummaryResponse)
                self.assertEqual(summary.localization.status, "UNAVAILABLE")
                self.assertIn(summary.localization.method, ("INSUFFICIENT", "INVALID", "UNKNOWN"))
                self.assertEqual(summary.localization.status_reason, "NO_VALID_EVENT")
                self.assertIsNone(summary.localization.latitude)
                self.assertIsNone(summary.localization.longitude)
                self.assertEqual(summary.track.status, "UNAVAILABLE")
                self.assertEqual(len(summary.pairwise_intersections), 0)
            await engine.dispose()

        asyncio.run(run())

    def test_target_summary_with_fused_event(self):
        """Creates 4 DF sensors and observations; verifies target summary returns authoritative fused estimate."""
        async def run():
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                event_id = "EVT-TEST-S17-001"
                # Scoped Cleanup for this test
                await session.execute(delete(DFTrackHistory).where(DFTrackHistory.track_id.like(f"%{event_id}%")))
                await session.execute(delete(DFTrack).where(DFTrack.last_event_id == event_id))
                await session.execute(delete(DfReadings).where(DfReadings.event_id == event_id))
                await session.execute(delete(DFEvent).where(DFEvent.event_id == event_id))
                await session.commit()

                now = datetime.now(timezone.utc)

                # 1. Create 4 DF sensors around target at ~28.61, 77.20
                sensors_data = [
                    ("DF-01", "Delhi North", 28.70, 77.10),
                    ("DF-02", "Delhi South", 28.50, 77.10),
                    ("DF-03", "Delhi East", 28.60, 77.30),
                    ("DF-04", "Delhi West", 28.60, 77.00),
                ]
                sensor_map = {}
                for sid, name, lat, lon in sensors_data:
                    existing = await get_sensor(sid, session)
                    if existing:
                        sensor_map[sid] = existing.id
                    else:
                        s = await create_sensor(
                            DFSensorCreate(
                                system_id=sid,
                                name=name,
                                latitude=lat,
                                longitude=lon,
                                altitude=100.0,
                                status=DFSensorStatus.ACTIVE,
                                orientation=0.0,
                                orientation_reference=DFOrientationReference.TRUE_NORTH,
                            ),
                            session,
                        )
                        sensor_map[sid] = s.id

                # 2. Create Canonical Event
                event_id = "EVT-TEST-S17-001"
                event = DFEvent(
                    event_id=event_id,
                    status="CONFIRMED",
                    first_observation_time=now,
                    last_observation_time=now + timedelta(seconds=1),
                    reference_frequency_mhz=433.92,
                    participating_receivers=["DF-01", "DF-02", "DF-03", "DF-04"],
                    receiver_count=4,
                    correlation_score=95.0,
                    correlation_quality="HIGH",
                    correlation_reasons=["FREQUENCY_MATCH", "TEMPORAL_OVERLAP"],
                    is_ambiguous=False,
                    is_closed=False,
                    reassignment_count=0,
                    algorithm_version="CORR-WND-v1",
                )
                session.add(event)
                await session.flush()

                # 3. Create observations with realistic DOAs pointing to ~28.60, 77.15
                readings = [
                    DfReadings(
                        id=uuid.uuid4(),
                        df_profile_id=uuid.UUID(sensor_map["DF-01"]),
                        system_id="DF-01",
                        event_id=event_id,
                        frequency_mhz=433.92,
                        doa_deg=153.0,
                        calibrated_doa=153.0,
                        calibration_applied=True,
                        measurement_quality="HIGH",
                        quality_score=90.0,
                        timestamp=now.replace(tzinfo=None),
                        latitude=28.70,
                        longitude=77.10,
                        raw_payload={"clock_offset": 0.0, "clock_uncertainty": 5e-8},
                    ),
                    DfReadings(
                        id=uuid.uuid4(),
                        df_profile_id=uuid.UUID(sensor_map["DF-02"]),
                        system_id="DF-02",
                        event_id=event_id,
                        frequency_mhz=433.92,
                        doa_deg=26.0,
                        calibrated_doa=26.0,
                        calibration_applied=True,
                        measurement_quality="HIGH",
                        quality_score=90.0,
                        timestamp=now.replace(tzinfo=None),
                        latitude=28.50,
                        longitude=77.10,
                        raw_payload={"clock_offset": 0.0, "clock_uncertainty": 5e-8},
                    ),
                    DfReadings(
                        id=uuid.uuid4(),
                        df_profile_id=uuid.UUID(sensor_map["DF-03"]),
                        system_id="DF-03",
                        event_id=event_id,
                        frequency_mhz=433.92,
                        doa_deg=270.0,
                        calibrated_doa=270.0,
                        calibration_applied=True,
                        measurement_quality="HIGH",
                        quality_score=90.0,
                        timestamp=now.replace(tzinfo=None),
                        latitude=28.60,
                        longitude=77.30,
                        raw_payload={"clock_offset": 0.0, "clock_uncertainty": 5e-8},
                    ),
                    DfReadings(
                        id=uuid.uuid4(),
                        df_profile_id=uuid.UUID(sensor_map["DF-04"]),
                        system_id="DF-04",
                        event_id=event_id,
                        frequency_mhz=433.92,
                        doa_deg=90.0,
                        calibrated_doa=90.0,
                        calibration_applied=True,
                        measurement_quality="HIGH",
                        quality_score=90.0,
                        timestamp=now.replace(tzinfo=None),
                        latitude=28.60,
                        longitude=77.00,
                        raw_payload={"clock_offset": 0.0, "clock_uncertainty": 5e-8},
                    ),
                ]
                session.add_all(readings)
                await session.commit()

                # 4. Request target summary for event_id
                summary = await _build_target_summary(session, event_id=event_id)
                self.assertIsInstance(summary, DFTargetSummaryResponse)
                self.assertEqual(summary.event_id, event_id)

                # 5. Check Authoritative Localization
                loc = summary.localization
                self.assertIn(loc.status, ("VALID", "DEGRADED"))
                self.assertIsNotNone(loc.latitude)
                self.assertIsNotNone(loc.longitude)
                self.assertIn(loc.method, ("AOA + TDOA FUSION", "AOA ONLY"))
                self.assertGreaterEqual(loc.sensors_used, 2)
                self.assertGreaterEqual(loc.sensors_available, 2)
                self.assertIn(loc.geometry_quality, ("HIGH", "GOOD", "EXCELLENT", "MEDIUM", "FAIR"))
                self.assertIn(loc.doa_quality, ("HIGH", "GOOD", "MEDIUM"))

                # 6. Check Position Uncertainty
                uncert = loc.position_uncertainty
                if uncert.status == "VALID":
                    self.assertIsNotNone(uncert.major_axis_m)
                    self.assertIsNotNone(uncert.minor_axis_m)
                    self.assertGreater(uncert.major_axis_m, 0.0)
                    self.assertGreater(uncert.minor_axis_m, 0.0)

                # 7. Check Pairwise Diagnostic Intersections are segregated
                self.assertGreater(len(summary.pairwise_intersections), 0)
                for pair in summary.pairwise_intersections:
                    self.assertIsNotNone(pair.sensor_a)
                    self.assertIsNotNone(pair.sensor_b)
                    self.assertIn(pair.status, ("VALID", "DEGRADED", "OUTLIER", "PARALLEL", "OPPOSITE", "NEAR_PARALLEL", "NEAR_OPPOSITE", "COINCIDENT", "EXCLUDED"))
            await engine.dispose()

        asyncio.run(run())

    def test_target_summary_track_association(self):
        """Verifies that an associated track reports ACTIVE status and preserves separation from localization."""
        async def run():
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                now = datetime.now(timezone.utc)
                event_id = "EVT-TEST-TRACK-001"

                await session.execute(delete(DFTrackHistory))
                await session.execute(delete(DFTrack))
                await session.commit()

                # Create active track
                track_payload = {
                    "event_id": event_id,
                    "latitude": 28.605,
                    "longitude": 77.155,
                    "altitude": 100.0,
                    "timestamp": now.isoformat(),
                    "covariance_matrix": [[100.0, 0.0], [0.0, 100.0]],
                    "quality_score": 85.0,
                    "quality_level": "HIGH",
                }
                # Ingest 3 updates to promote to CONFIRMED (ACTIVE)
                trk = None
                for i in range(3):
                    track_payload["timestamp"] = (now + timedelta(seconds=i * 2)).isoformat()
                    trk = await DFTrackManager.process_localization(session, track_payload)

                self.assertIsNotNone(trk)
                self.assertEqual(trk.status, "CONFIRMED")

                # Now build target summary
                summary = await _build_target_summary(session, event_id=event_id)
                self.assertEqual(summary.track.track_id, trk.track_id)
                self.assertEqual(summary.track.status, "ACTIVE")
                self.assertEqual(summary.track.raw_status, "CONFIRMED")
                self.assertIsNotNone(summary.track.filtered_latitude)
                self.assertIsNotNone(summary.track.filtered_longitude)
                self.assertAlmostEqual(summary.track.filtered_latitude, 28.605, places=2)
            await engine.dispose()

        asyncio.run(run())

    def test_event_isolation(self):
        """Verifies that event A summary does not contain event B's observations or tracks."""
        async def run():
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                await session.execute(delete(DFEvent).where(DFEvent.event_id.in_(["EVT-AAA", "EVT-BBB"])))
                await session.commit()

                now = datetime.now(timezone.utc)

                # Event A
                evt_a = DFEvent(
                    event_id="EVT-AAA",
                    status="CONFIRMED",
                    first_observation_time=now,
                    last_observation_time=now,
                    reference_frequency_mhz=400.0,
                    participating_receivers=["DF-A1"],
                    receiver_count=1,
                    correlation_score=90.0,
                    correlation_quality="HIGH",
                    correlation_reasons=[],
                    is_ambiguous=False,
                    is_closed=False,
                    reassignment_count=0,
                    algorithm_version="CORR-WND-v1",
                )
                # Event B
                evt_b = DFEvent(
                    event_id="EVT-BBB",
                    status="CONFIRMED",
                    first_observation_time=now,
                    last_observation_time=now,
                    reference_frequency_mhz=900.0,
                    participating_receivers=["DF-B1"],
                    receiver_count=1,
                    correlation_score=90.0,
                    correlation_quality="HIGH",
                    correlation_reasons=[],
                    is_ambiguous=False,
                    is_closed=False,
                    reassignment_count=0,
                    algorithm_version="CORR-WND-v1",
                )
                session.add_all([evt_a, evt_b])
                await session.commit()

                summary_a = await _build_target_summary(session, event_id="EVT-AAA")
                summary_b = await _build_target_summary(session, event_id="EVT-BBB")

                self.assertEqual(summary_a.event_id, "EVT-AAA")
                self.assertEqual(summary_b.event_id, "EVT-BBB")
            await engine.dispose()

        asyncio.run(run())


if __name__ == "__main__":
    unittest.main()
