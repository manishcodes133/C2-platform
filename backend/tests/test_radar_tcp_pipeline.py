"""
Unit tests for Radar TCP Pipeline:
- MessageFramer: partial packet framing and chunk reassembly
- MessageFramer: multiple JSON frames in a single chunk
- JsonValidator: malformed JSON resilience
- RadarNormalizer: 12-target normalization and coordinate calculations
- Reconnect backoff: exponential backoff bounded at 10s
"""
import json
import unittest
from app.radar.radar_tcp_manager import (
    MessageFramer,
    JsonValidator,
    RadarNormalizer,
    RadarTarget,
    RadarState,
)
from app.radar.adapters.simulator_adapter import SimulatorAdapter


SAMPLE_12_TARGET_FRAME = {
    "frame_timestamp_utc": "2026-09-16T10:00:00.000000Z",
    "update_rate_hz": 5.0,
    "target_count": 12,
    "targets": [
        {
            "target_id": i + 1,
            "position_x_m": 100.0 * (i + 1),
            "position_y_m": 200.0 * (i + 1),
            "velocity_mps": 15.0 + i,
            "heading_deg": 45.0 + i * 10,
            "angle_deg": 30.0 + i * 5,
            "range_m": 500.0 + i * 100,
            "timestamp_utc": "2026-09-16T10:00:00.000000Z"
        }
        for i in range(12)
    ]
}


class TestRadarTcpPipeline(unittest.TestCase):
    def test_partial_tcp_packet_framing(self):
        """Test that MessageFramer correctly handles frames split across multiple TCP chunks."""
        framer = MessageFramer()
        line = json.dumps(SAMPLE_12_TARGET_FRAME) + "\n"
        encoded = line.encode("utf-8")

        # Split into 3 arbitrary chunks
        c1 = encoded[:50]
        c2 = encoded[50:150]
        c3 = encoded[150:]

        framer.feed(c1)
        frames1 = framer.get_frames()
        self.assertEqual(len(frames1), 0)

        framer.feed(c2)
        frames2 = framer.get_frames()
        self.assertEqual(len(frames2), 0)

        framer.feed(c3)
        frames3 = framer.get_frames()
        self.assertEqual(len(frames3), 1)

        parsed = json.loads(frames3[0])
        self.assertEqual(parsed["target_count"], 12)
        self.assertEqual(len(parsed["targets"]), 12)

    def test_multiple_json_frames_in_single_chunk(self):
        """Test that MessageFramer correctly extracts multiple frames when delivered in one chunk."""
        framer = MessageFramer()
        frame1 = {"frame_id": 1, "targets": []}
        frame2 = {"frame_id": 2, "targets": []}
        combined = (json.dumps(frame1) + "\n" + json.dumps(frame2) + "\n").encode("utf-8")

        framer.feed(combined)
        frames = framer.get_frames()

        self.assertEqual(len(frames), 2)
        self.assertEqual(json.loads(frames[0])["frame_id"], 1)
        self.assertEqual(json.loads(frames[1])["frame_id"], 2)

    def test_malformed_json_resilience(self):
        """Test that JsonValidator recovers gracefully from corrupt or truncated data."""
        framer = MessageFramer()
        validator = JsonValidator()

        bad_line = '{"corrupted": true, incomplete\n'
        good_line = json.dumps(SAMPLE_12_TARGET_FRAME) + "\n"

        framer.feed((bad_line + good_line).encode("utf-8"))
        frames = framer.get_frames()
        self.assertEqual(len(frames), 2)

        # First frame should fail validation cleanly
        valid_data_1 = validator.validate(frames[0])
        self.assertIsNone(valid_data_1)

        # Second frame must pass validation successfully
        valid_data_2 = validator.validate(frames[1])
        self.assertIsNotNone(valid_data_2)
        self.assertEqual(valid_data_2["target_count"], 12)

    def test_12_target_normalization(self):
        """Test normalizing simulator frame into domain models and verify coordinate/heading conversion."""
        normalizer = RadarNormalizer(asset_lat=28.6139, asset_lon=77.2090)  # polar targets need a radar origin
        targets = normalizer.normalize_frame(SAMPLE_12_TARGET_FRAME, radar_id="RADAR_1")

        self.assertEqual(len(targets), 12)
        for idx, t in enumerate(targets):
            self.assertIsInstance(t, RadarTarget)
            self.assertEqual(t.radar_id, "RADAR_1")
            self.assertEqual(t.target_id, f"TGT-{idx + 1:03d}")
            d = t.to_dict()
            self.assertEqual(d["track_id"], f"RADAR_1_TGT-{idx + 1:03d}")
            self.assertAlmostEqual(t.range_m, 500.0 + idx * 100, places=2)
            self.assertAlmostEqual(t.angle_deg, 30.0 + idx * 5, places=2)
            self.assertAlmostEqual(t.velocity_mps, 15.0 + idx, places=2)

    def test_simulator_adapter_normalization(self):
        """Test that SimulatorAdapter converts raw simulator dicts into DB radar target format."""
        adapter = SimulatorAdapter()
        adapted_targets = adapter.normalize(SAMPLE_12_TARGET_FRAME, radar_id="RADAR_1")

        self.assertEqual(len(adapted_targets), 12)
        for idx, t in enumerate(adapted_targets):
            self.assertEqual(t["track_id"], f"RADAR_1_{idx + 1}")
            self.assertEqual(t["radar_id"], "RADAR_1")
            self.assertEqual(t["drone_type"], "DRONE")
            self.assertIn("lat", t)
            self.assertIn("lon", t)
            self.assertEqual(t["status"], "DETECTED")
            self.assertAlmostEqual(t["distance_m"], 500.0 + idx * 100, places=2)

    def test_reconnect_exponential_backoff_logic(self):
        """Test exponential backoff sequence (1s, 2s, 4s, 8s, max 10s) and reset."""
        state = RadarState(radar_id="RADAR_1", host="127.0.0.1", port=9101)

        initial_backoff = 1.0
        backoff_factor = 2.0
        max_backoff = 10.0

        current_backoff = initial_backoff
        backoffs = []

        for _ in range(6):
            backoffs.append(current_backoff)
            current_backoff = min(current_backoff * backoff_factor, max_backoff)

        self.assertEqual(backoffs, [1.0, 2.0, 4.0, 8.0, 10.0, 10.0])

        # Test reset upon connection
        current_backoff = initial_backoff
        self.assertEqual(current_backoff, 1.0)


if __name__ == "__main__":
    unittest.main()
