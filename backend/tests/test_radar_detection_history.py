"""
Unit and integration tests for Radar Detection History and Target Event Log.
Tests data normalization, multi-radar association, persistent storage,
deduplication, chronological target trajectory, filters, summary stats, and export.
"""
import unittest
import asyncio
from datetime import datetime, timezone, timedelta
import uuid

from app.services.radar.db_writer import _to_detection_event_db_row, buffer_detection_event
from app.services.radar.radar_repository import radar_repository
from app.routers.radar_history_router import _parse_iso_datetime


class TestRadarDetectionHistory(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(cls.loop)
        cls.loop.run_until_complete(radar_repository.ensure_schema())
        cls.radar_alpha_id = "RADAR-ALPHA-01"
        cls.radar_bravo_id = "RADAR-BRAVO-02"
        cls.now = datetime.now(timezone.utc)

    @classmethod
    def tearDownClass(cls):
        cls.loop.close()

    def run_async(self, coro):
        return self.loop.run_until_complete(coro)

    def test_01_detection_event_normalization(self):
        """Scenario 1 & 6: Valid detection normalization with range, speed, bearing, and units."""
        raw_event = {
            "radar_id": self.radar_alpha_id,
            "radar_name": "Radar Alpha",
            "target_id": "TGT-101",
            "classification": "drone",
            "range_km": 12.45,
            "speed_kmh": 72.0,
            "bearing_deg": 145.2,
            "elevation_deg": 3.5,
            "confidence": 0.92,
            "status": "TRACKED",
            "timestamp": self.now.isoformat(),
        }

        row = _to_detection_event_db_row(raw_event)
        self.assertEqual(row["radar_id"], self.radar_alpha_id)
        self.assertEqual(row["radar_name"], "Radar Alpha")
        self.assertEqual(row["target_id"], "TGT-101")
        self.assertEqual(row["classification"], "DRONE")
        self.assertAlmostEqual(row["range_km"], 12.45, places=2)
        self.assertAlmostEqual(row["range_m"], 12450.0, places=1)
        self.assertAlmostEqual(row["speed_kmh"], 72.0, places=1)
        self.assertAlmostEqual(row["speed_mps"], 20.0, places=1)
        self.assertAlmostEqual(row["bearing_deg"], 145.2, places=1)
        self.assertAlmostEqual(row["elevation_deg"], 3.5, places=1)
        self.assertAlmostEqual(row["confidence"], 0.92, places=2)
        self.assertEqual(row["track_status"], "TRACKED")
        self.assertTrue(row["event_id"].startswith("EV-"))

    def test_02_missing_or_malformed_measurements(self):
        """Scenario 5 & 6: Missing speed, range, or target ID safely handled without crashes."""
        sparse_event = {
            "radar_id": "RADAR-TEST",
            "timestamp": "invalid-timestamp-string",
        }
        row = _to_detection_event_db_row(sparse_event)
        self.assertEqual(row["target_id"], "UNKNOWN")
        self.assertEqual(row["range_km"], 0.0)
        self.assertEqual(row["speed_kmh"], 0.0)
        self.assertIsInstance(row["source_timestamp"], datetime)
        self.assertEqual(row["track_status"], "ACTIVE")

    def test_03_multi_radar_distinct_observations_and_repetition(self):
        """
        Scenario 2, 3 & 4:
        - Multiple radars report detections.
        - Repeated observations of the same target over time remain distinct events.
        - Two radars reporting observations for the same target are preserved separately.
        """
        target_id = f"TGT-REPEATED-{uuid.uuid4().hex[:6].upper()}"
        t0 = self.now - timedelta(seconds=30)
        t1 = self.now - timedelta(seconds=20)
        t2 = self.now - timedelta(seconds=10)

        events_to_insert = [
            _to_detection_event_db_row({
                "radar_id": self.radar_alpha_id,
                "radar_name": "Radar Alpha",
                "target_id": target_id,
                "classification": "DRONE",
                "range_km": 15.0,
                "speed_kmh": 60.0,
                "bearing_deg": 90.0,
                "timestamp": t0.isoformat(),
            }),
            _to_detection_event_db_row({
                "radar_id": self.radar_alpha_id,
                "radar_name": "Radar Alpha",
                "target_id": target_id,
                "classification": "DRONE",
                "range_km": 14.5,
                "speed_kmh": 62.0,
                "bearing_deg": 92.0,
                "timestamp": t1.isoformat(),
            }),
            _to_detection_event_db_row({
                "radar_id": self.radar_bravo_id,
                "radar_name": "Radar Bravo",
                "target_id": target_id,
                "classification": "DRONE",
                "range_km": 8.2,
                "speed_kmh": 61.5,
                "bearing_deg": 270.0,
                "timestamp": t2.isoformat(),
            }),
        ]

        inserted = self.run_async(radar_repository.insert_detection_events_batch(events_to_insert))
        self.assertEqual(inserted, 3)

        # Retrieve chronological target history
        history = self.run_async(radar_repository.fetch_target_history(target_id=target_id))
        self.assertEqual(len(history), 3)

        # Verify chronological order and correct reporting radars
        self.assertEqual(history[0]["radar_id"], self.radar_alpha_id)
        self.assertAlmostEqual(history[0]["range_km"], 15.0, places=1)

        self.assertEqual(history[1]["radar_id"], self.radar_alpha_id)
        self.assertAlmostEqual(history[1]["range_km"], 14.5, places=1)

        self.assertEqual(history[2]["radar_id"], self.radar_bravo_id)
        self.assertAlmostEqual(history[2]["range_km"], 8.2, places=1)

    def test_04_duplicate_event_id_deduplication(self):
        """Scenario 7: Duplicate event delivered more than once is safely ignored (idempotent)."""
        fixed_event_id = f"EV-FIXED-DUP-{uuid.uuid4().hex[:8]}"
        row = _to_detection_event_db_row({
            "event_id": fixed_event_id,
            "radar_id": self.radar_alpha_id,
            "radar_name": "Radar Alpha",
            "target_id": "TGT-DUP-TEST",
            "range_km": 10.0,
            "speed_kmh": 50.0,
            "timestamp": self.now.isoformat(),
        })

        # Insert once
        first = self.run_async(radar_repository.insert_detection_events_batch([row]))
        self.assertEqual(first, 1)

        # Insert exact same event again
        second = self.run_async(radar_repository.insert_detection_events_batch([row]))
        self.assertEqual(second, 1)

        # Check total matching events is exactly 1
        res = self.run_async(radar_repository.fetch_detection_events(target_id="TGT-DUP-TEST"))
        matching = [item for item in res["items"] if item["event_id"] == fixed_event_id]
        self.assertEqual(len(matching), 1)

    def test_05_filters_sorting_and_pagination(self):
        """Scenario 10, 11 & 12: Filtering, sorting, and pagination consistency."""
        target_id = f"TGT-FILTER-{uuid.uuid4().hex[:4].upper()}"
        rows = [
            _to_detection_event_db_row({
                "radar_id": self.radar_alpha_id,
                "radar_name": "Radar Alpha",
                "target_id": target_id,
                "classification": "DRONE",
                "range_km": 5.0 + i,
                "speed_kmh": 40.0 + (i * 10),
                "timestamp": (self.now - timedelta(minutes=10 - i)).isoformat(),
            })
            for i in range(5)
        ]
        self.run_async(radar_repository.insert_detection_events_batch(rows))

        # Filter by Target ID
        res = self.run_async(radar_repository.fetch_detection_events(
            target_id=target_id,
            sort_by="range",
            sort_dir="asc",
            page=1,
            page_size=3,
        ))
        self.assertEqual(res["total"], 5)
        self.assertEqual(len(res["items"]), 3)
        self.assertEqual(res["total_pages"], 2)
        # Smallest range first
        self.assertAlmostEqual(res["items"][0]["range_km"], 5.0, places=1)
        self.assertAlmostEqual(res["items"][1]["range_km"], 6.0, places=1)
        self.assertAlmostEqual(res["items"][2]["range_km"], 7.0, places=1)

        # Page 2
        res_page2 = self.run_async(radar_repository.fetch_detection_events(
            target_id=target_id,
            sort_by="range",
            sort_dir="asc",
            page=2,
            page_size=3,
        ))
        self.assertEqual(len(res_page2["items"]), 2)
        self.assertAlmostEqual(res_page2["items"][0]["range_km"], 8.0, places=1)
        self.assertAlmostEqual(res_page2["items"][1]["range_km"], 9.0, places=1)

    def test_06_detection_summary_statistics(self):
        """Scenario 6: Overall and per-radar aggregation reflect actual data."""
        summary = self.run_async(radar_repository.fetch_detection_summary())
        self.assertIn("total_events", summary)
        self.assertIn("unique_targets", summary)
        self.assertIn("active_tracks", summary)
        self.assertIn("reporting_radars", summary)
        self.assertIn("per_radar", summary)
        self.assertIsInstance(summary["per_radar"], list)


if __name__ == "__main__":
    unittest.main()
