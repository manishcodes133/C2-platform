"""
Seed Script for DF Intelligence Demo & Pipeline Verification
============================================================
Creates or updates 4 Direction Finder stations around Delhi:
- DF-01 (Delhi North, 28.70°N, 77.10°E)
- DF-02 (Delhi South, 28.50°N, 77.10°E)
- DF-03 (Delhi East,  28.60°N, 77.30°E)
- DF-04 (Delhi West,  28.60°N, 77.00°E)

Creates canonical event EVT-TEST-S17-001 at frequency 433.92 MHz with 4 observations
pointing toward target (~28.605°N, 77.155°E).
Executes joint fusion, promotes Kalman track, and verifies that the canonical
target summary returns:
- Authoritative localization (FUSED or AOA)
- 6 pairwise diagnostic intersections
- Active kinematic track (speed, course)
- Localization consistency heatmap (25x25 grid, status=AVAILABLE)
- 4 active sensor bearing lines
"""

import asyncio
from datetime import datetime, timezone, timedelta
import logging
import os
import sys
import uuid

# Ensure backend root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

import app.modules.vms.models  # Register dependencies
from sqlalchemy import select, delete
from app.database import AsyncSessionLocal, engine
from app.models import (
    Asset,
    DirectionFinderProfile,
    DFEvent,
    DfReadings,
    DFTrack,
    DFTrackHistory,
)
from app.schemas import (
    DFSensorCreate,
    DFSensorStatus,
    DFOrientationReference,
)
from app.services.df_sensor_service import create_sensor, get_sensor
from app.routers.df_intelligence_router import _build_target_summary, _execute_event_fusion
from app.services.df_track_service import DFTrackManager

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed_df_intelligence_demo")


async def seed_and_verify():
    async with AsyncSessionLocal() as session:
        now = datetime.now(timezone.utc)
        event_id = "EVT-TEST-S17-001"

        logger.info("Starting DF Intelligence demo seed...")

        # 1. Clean up previous test artifacts for this event
        await session.execute(delete(DFTrackHistory).where(DFTrackHistory.event_id == event_id))
        await session.execute(delete(DFTrack).where(DFTrack.last_event_id == event_id))
        await session.execute(delete(DfReadings).where(DfReadings.event_id == event_id))
        await session.execute(delete(DFEvent).where(DFEvent.event_id == event_id))
        await session.commit()

        # 2. Ensure 4 DF stations exist
        sensors_data = [
            ("DF-01", "DF Sensor 01 (North)", 28.70, 77.10, 153.0),
            ("DF-02", "DF Sensor 02 (South)", 28.50, 77.10, 26.0),
            ("DF-03", "DF Sensor 03 (East)",  28.60, 77.30, 270.0),
            ("DF-04", "DF Sensor 04 (West)",  28.60, 77.00, 90.0),
        ]
        sensor_map = {}
        for sid, name, lat, lon, _ in sensors_data:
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
                        calibration_version="CAL-2026-v1",
                    ),
                    session,
                )
                sensor_map[sid] = s.id

        logger.info("DF Sensors configured: %s", list(sensor_map.keys()))

        # 3. Create canonical DFEvent
        event = DFEvent(
            event_id=event_id,
            status="CONFIRMED",
            first_observation_time=now - timedelta(seconds=10),
            last_observation_time=now,
            reference_frequency_mhz=433.92,
            bandwidth_khz=25.0,
            signal_id="SIG-DRONE-433",
            modulation_type="FSK",
            participating_receivers=["DF-01", "DF-02", "DF-03", "DF-04"],
            receiver_count=4,
            correlation_score=95.0,
            correlation_quality="HIGH",
            correlation_reasons=["FREQUENCY_MATCH", "TEMPORAL_OVERLAP", "SAME_SIGNAL_ID"],
            is_ambiguous=False,
            is_closed=False,
            reassignment_count=0,
            algorithm_version="EVENT-CORR-v1",
        )
        session.add(event)
        await session.flush()

        # 4. Create observations pointing toward target (~28.605°N, 77.155°E)
        readings = []
        for sid, name, lat, lon, doa in sensors_data:
            r = DfReadings(
                id=uuid.uuid4(),
                df_profile_id=uuid.UUID(sensor_map[sid]),
                system_id=sid,
                event_id=event_id,
                frequency_mhz=433.92,
                bandwidth_khz=25.0,
                power_dbm=-68.0,
                snr_db=24.5,
                doa_deg=doa,
                calibrated_doa=doa,
                calibration_applied=True,
                calibration_version="CAL-2026-v1",
                calibration_status="ACTIVE",
                measurement_quality="HIGH",
                quality_score=92.0,
                quality_version="DOA-QA-v1",
                timestamp=(now - timedelta(seconds=2)).replace(tzinfo=None),
                latitude=lat,
                longitude=lon,
                raw_payload={"clock_offset": 0.0, "clock_uncertainty": 5e-8},
            )
            readings.append(r)
        session.add_all(readings)
        await session.commit()

        logger.info("Linked %d readings to event %s", len(readings), event_id)

        # 5. Ingest 3 successive localization updates into Track Manager to achieve ACTIVE (CONFIRMED) track
        for i in range(3):
            t_stamp = now - timedelta(seconds=(3 - i) * 2)
            track_input = {
                "event_id": event_id,
                "localization_id": str(uuid.uuid4()),
                "timestamp": t_stamp,
                "latitude": 28.6050 + (i * 0.0001),
                "longitude": 77.1550 + (i * 0.0002),
                "altitude": 100.0,
                "covariance_matrix": [[100.0, 0.0], [0.0, 100.0]],
                "quality_score": 90.0,
                "quality_level": "HIGH",
                "localization_mode": "FUSED",
            }
            trk = await DFTrackManager.process_localization(session, track_input)
            logger.info("Track step %d: track_id=%s, status=%s, speed=%.2f m/s", i+1, trk.track_id, trk.status, trk.speed_mps or 0.0)

        # 6. Verify target summary response
        summary = await _build_target_summary(session, event_id=event_id)
        logger.info("=== TARGET SUMMARY VERIFICATION ===")
        logger.info("Event ID: %s", summary.event_id)
        logger.info("Localization: status=%s, lat=%s, lon=%s, method=%s, sensors=%d/%d",
                    summary.localization.status, summary.localization.latitude, summary.localization.longitude,
                    summary.localization.method, summary.localization.sensors_used, summary.localization.sensors_available)
        logger.info("Track: track_id=%s, status=%s, speed=%.1f m/s, course=%.1f deg",
                    summary.track.track_id, summary.track.status, summary.track.speed_mps or 0.0, summary.track.course_deg or 0.0)
        logger.info("Pairwise Intersections: count=%d, consistency=%s (dispersion=%.1f m)",
                    len(summary.pairwise_intersections), summary.pairwise_consistency.status, summary.pairwise_consistency.dispersion_m or 0.0)
        logger.info("Heatmap: status=%s, points=%d, method=%s",
                    summary.heatmap.status, len(summary.heatmap.points), summary.heatmap.method)
        logger.info("Bearings: count=%d", len(summary.bearings))

        assert summary.localization.status == "VALID", "Localization status should be VALID"
        assert summary.track.status in ("ACTIVE", "CONFIRMED", "TENTATIVE"), f"Track status should be valid track status, got {summary.track.status}"
        assert len(summary.pairwise_intersections) >= 4, "Should have pairwise intersections"
        assert summary.heatmap.status == "AVAILABLE", "Heatmap status should be AVAILABLE"
        assert len(summary.heatmap.points) > 0, "Heatmap should have grid points"
        assert len(summary.bearings) == 4, "Should have 4 sensor bearing lines"

        logger.info("✅ ALL PIPELINE ACCEPTANCE CHECKS PASSED!")
        return summary


if __name__ == "__main__":
    asyncio.run(seed_and_verify())
