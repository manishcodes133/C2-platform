"""Dual-axis DF tracking: DF/APU geometry, range from the reading, on-target check."""

import unittest
from unittest import mock

from app.services.apu import df_tracker
from app.services.apu.df_tracker import DFApuTracker, extract_reading_geometry
from app.services.apu.dual_axis_controller import DualAxisAPURefusal
from app.utils.bearing import calculate_apu_doa, calculate_bearing, distance_m

# Real values from the Intelli RF simulation feed (target G001-035).
STATION = (12.767679, 77.795577)
TARGET = (12.9036764, 77.7844242)
DOA = 355.43
RANGE_KM = 15.17
APU = (12.7600, 77.8100)  # a few hundred metres from the DF station


class FakeDualController:
    def __init__(self):
        self.az_available = True
        self.el_available = True
        self.busy = False
        self.az = 0.0
        self.el = 0.0
        self.calls = []

    def is_busy(self):
        return self.busy

    def check_targets(self, az=None, el=None):
        if az is not None and not -170.0 <= az <= 170.0:
            return "Azimuth target must be between -170° and 170°."
        if el is not None and not -90.0 <= el <= 90.0:
            return "Elevation target must be between -90° and 90°."
        return None

    def go_to(self, az, el=None, *_):
        self.calls.append((az, el))

    def get_az_position(self):
        return self.az

    def get_el_position(self):
        return self.el


def reading(**extra):
    base = {
        "target_id": "G001-035",
        "system_id": "DF-001",
        "doa": DOA,
        "raw_df_payload": {
            "range_km": RANGE_KM,
            "station_lat": STATION[0],
            "station_lon": STATION[1],
            "lat": TARGET[0],
            "lon": TARGET[1],
        },
    }
    base.update(extra)
    return base


def geometry(**extra):
    g = {
        "df_lat": STATION[0], "df_lon": STATION[1],
        "apu_lat": APU[0], "apu_lon": APU[1], "df_offset_deg": 0.0,
    }
    g.update(extra)
    return g


class TestGeometry(unittest.TestCase):
    def test_packet_range_and_bearing_match_the_positions(self):
        self.assertAlmostEqual(distance_m(*STATION, *TARGET) / 1000.0, RANGE_KM, delta=0.05)
        self.assertAlmostEqual(calculate_bearing(*STATION, *TARGET), DOA, delta=0.05)

    def test_real_range_points_the_apu_at_the_target(self):
        expected = calculate_bearing(*APU, *TARGET)
        got = calculate_apu_doa(*STATION, *APU, DOA, range_m=RANGE_KM * 1000)
        self.assertAlmostEqual(got, expected, delta=0.1)

    def test_assumed_range_is_wrong_for_a_baseline(self):
        expected = calculate_bearing(*APU, *TARGET)
        wrong = calculate_apu_doa(*STATION, *APU, DOA, range_m=2000)
        self.assertGreater(abs(wrong - expected), 1.0)

    def test_a_range_is_required_there_is_no_built_in_default(self):
        with self.assertRaises(TypeError):
            calculate_apu_doa(*STATION, *APU, DOA)  # type: ignore[call-arg]
        for bad in (0, -1, None):
            with self.assertRaises(ValueError):
                calculate_apu_doa(*STATION, *APU, DOA, range_m=bad)  # type: ignore[arg-type]

    def test_extract_geometry_from_nested_and_flat_readings(self):
        info = extract_reading_geometry(reading())
        self.assertAlmostEqual(info["range_m"], 15170.0)
        self.assertEqual((info["station_lat"], info["station_lon"]), STATION)
        flat = extract_reading_geometry({"range_km": 2.0})
        self.assertEqual(flat["range_m"], 2000.0)
        self.assertIsNone(extract_reading_geometry({"target_id": "x"})["range_m"])
        self.assertIsNone(extract_reading_geometry({"range_km": 0})["range_m"])


class TestDualTracker(unittest.TestCase):
    def setUp(self):
        self.ctrl = FakeDualController()
        manager = mock.Mock()
        manager.active = self.ctrl
        patcher = mock.patch.object(df_tracker, "get_dual_axis_apu_manager", return_value=manager)
        patcher.start()
        self.addCleanup(patcher.stop)

    def start(self, **kwargs):
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF-001", 10.0, mode="dual", geometry=geometry(), **kwargs)
        self.ctrl.calls.clear()
        return t

    def test_dual_start_requires_geometry(self):
        with self.assertRaises(ValueError):
            DFApuTracker("a").start("t", "s", 10.0, mode="dual")

    def test_live_reading_steers_azimuth_with_range_from_reading(self):
        t = self.start(el_target=15.0)
        t.on_reading(reading())
        expected = calculate_bearing(*APU, *TARGET)
        expected = expected - 360.0 if expected > 180 else expected
        self.assertEqual(len(self.ctrl.calls), 1)
        az, el = self.ctrl.calls[0]
        self.assertAlmostEqual(az, expected, delta=0.1)
        self.assertEqual(el, 15.0)
        st = t.status()
        self.assertEqual(st["range_source"], "reading")
        self.assertAlmostEqual(st["range_m"], 15170.0)
        self.assertGreater(st["baseline_m"], 100)

    def test_elevation_defaults_to_30_degrees(self):
        t = self.start()
        t.on_reading(reading())
        self.assertEqual(self.ctrl.calls[0][1], 30.0)
        self.assertEqual(t.status()["el_target"], 30.0)

    def test_default_elevation_can_be_configured(self):
        with mock.patch.dict("os.environ", {"APU_TRACK_DEFAULT_ELEVATION_DEG": "45"}):
            t = self.start()
        self.assertEqual(t.status()["el_target"], 45.0)
        with mock.patch.dict("os.environ", {"APU_TRACK_DEFAULT_ELEVATION_DEG": "500"}):  # invalid -> 30
            self.assertEqual(self.start().status()["el_target"], 30.0)

    def test_single_axis_tracking_has_no_elevation(self):
        t = DFApuTracker("apu-s")
        self.assertIsNone(t.status()["el_target"])

    def test_operator_elevation_is_applied_immediately_when_idle(self):
        t = self.start()
        self.ctrl.el = 30.0
        t.set_elevation(55.0)
        self.assertEqual(self.ctrl.calls, [(None, 55.0)])  # elevation only, azimuth untouched
        self.assertEqual(t.status()["el_target"], 55.0)

    def test_operator_elevation_waits_while_the_apu_is_moving_then_follows(self):
        t = self.start()
        self.ctrl.el = 30.0
        self.ctrl.busy = True
        t.set_elevation(55.0)
        self.assertEqual(self.ctrl.calls, [])  # stored, not sent
        self.assertEqual(t.status()["el_target"], 55.0)
        self.ctrl.busy = False
        t.on_reading(reading())  # azimuth moves and carries the new elevation
        self.assertEqual(self.ctrl.calls[-1][1], 55.0)

    def test_elevation_is_synced_even_when_azimuth_is_already_right(self):
        t = self.start()
        t.on_reading(reading())               # azimuth moves to the target
        self.ctrl.calls.clear()
        self.ctrl.el = 10.0                    # elevation is off (e.g. moved by hand)
        t.on_reading(reading())               # same bearing -> inside the deadband
        self.assertEqual(self.ctrl.calls, [(None, 30.0)])
        self.ctrl.calls.clear()
        self.ctrl.el = 30.0
        t.on_reading(reading())               # now everything is right: no command
        self.assertEqual(self.ctrl.calls, [])

    def test_invalid_operator_elevation_is_refused(self):
        t = self.start()
        with self.assertRaises(DualAxisAPURefusal):
            t.set_elevation(120.0)
        self.assertEqual(t.status()["el_target"], 30.0)  # unchanged

    def test_elevation_cannot_be_set_when_not_tracking(self):
        t = DFApuTracker("apu-x")
        with self.assertRaises(ValueError):
            t.set_elevation(40.0)
        self.start().stop()
        t2 = self.start()
        t2.stop()
        with self.assertRaises(ValueError):
            t2.set_elevation(40.0)

    def test_reading_without_range_uses_the_df_circle_range(self):
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF-001", 10.0, mode="dual",
                geometry=geometry(default_range_m=3000.0, default_range_source="circle_range"))
        self.ctrl.calls.clear()
        r = reading()
        r["raw_df_payload"] = {}
        t.on_reading(r)
        st = t.status()
        self.assertEqual((st["range_m"], st["range_source"]), (3000.0, "circle_range"))
        self.assertEqual(len(self.ctrl.calls), 1)

    def test_range_in_the_reading_wins_over_the_fallback(self):
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF-001", 10.0, mode="dual",
                geometry=geometry(default_range_m=3000.0, default_range_source="circle_range"))
        t.on_reading(reading())  # carries range_km = 15.17
        st = t.status()
        self.assertEqual(st["range_source"], "reading")
        self.assertAlmostEqual(st["range_m"], 15170.0)

    def test_no_range_anywhere_does_not_guess_and_does_not_move(self):
        t = self.start()  # geometry() has no default range
        r = reading()
        r["raw_df_payload"] = {}
        t.on_reading(r)
        self.assertEqual(self.ctrl.calls, [])
        self.assertIn("No target range", t.status()["last_error"])

    def test_configured_default_range_is_optional_and_never_built_in(self):
        with mock.patch.dict("os.environ", {}, clear=False):
            import os
            os.environ.pop("APU_DF_DEFAULT_RANGE_M", None)
            self.assertIsNone(df_tracker.configured_default_range_m())
        with mock.patch.dict("os.environ", {"APU_DF_DEFAULT_RANGE_M": "2500"}):
            self.assertEqual(df_tracker.configured_default_range_m(), 2500.0)
        with mock.patch.dict("os.environ", {"APU_DF_DEFAULT_RANGE_M": "abc"}):
            self.assertIsNone(df_tracker.configured_default_range_m())
        with mock.patch.dict("os.environ", {"APU_DF_DEFAULT_RANGE_M": "-5"}):
            self.assertIsNone(df_tracker.configured_default_range_m())

    def test_other_targets_and_systems_are_ignored(self):
        t = self.start()
        t.on_reading(reading(target_id="OTHER"))
        t.on_reading(reading(system_id="DF-999"))
        self.assertEqual(self.ctrl.calls, [])

    def test_df_can_be_matched_by_asset_name_or_node_id(self):
        # UI says "DF2"; the reading carries the display name and the node id
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF2", 10.0, mode="dual", geometry=geometry())
        self.ctrl.calls.clear()
        t.on_reading(reading(system_id="DF2", network_node_id="DF-002"))
        self.assertEqual(len(self.ctrl.calls), 1)
        # tracker started with the node id still matches a reading carrying both names
        t2 = DFApuTracker("apu-2")
        t2.start("G001-035", "DF-002", 10.0, mode="dual", geometry=geometry())
        self.ctrl.calls.clear()
        t2.on_reading(reading(system_id="DF2", network_node_id="DF-002"))
        self.assertEqual(len(self.ctrl.calls), 1)
        # a different station is still ignored
        self.ctrl.calls.clear()
        t2.on_reading(reading(system_id="DF1", network_node_id="DF-001"))
        self.assertEqual(self.ctrl.calls, [])

    def test_df_offset_rotates_the_bearing(self):
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF-001", 10.0, mode="dual", geometry=geometry(df_offset_deg=30.0))
        self.ctrl.calls.clear()
        t.on_reading(reading())
        plain = DFApuTracker("apu-2")
        plain.start("G001-035", "DF-001", 10.0, mode="dual", geometry=geometry())
        offset_az = self.ctrl.calls[0][0]
        self.ctrl.calls.clear()
        plain.on_reading(reading())
        self.assertGreater(abs(offset_az - self.ctrl.calls[0][0]), 5.0)

    def test_busy_apu_skips_the_move_without_an_error(self):
        t = self.start()
        self.ctrl.busy = True
        t.on_reading(reading())
        self.assertEqual(self.ctrl.calls, [])
        self.assertIsNone(t.status()["last_error"])

    def test_dead_zone_is_refused_and_reported(self):
        # APU due north of the target: it must point south (~180 deg), which is the
        # azimuth dead zone (limit is +/-170), so the move is refused and reported.
        t = DFApuTracker("apu-1")
        t.start("G001-035", "DF-001", 10.0, mode="dual",
                geometry=geometry(apu_lat=TARGET[0] + 0.3, apu_lon=TARGET[1]))
        self.ctrl.calls.clear()
        t.on_reading(reading())
        self.assertEqual(self.ctrl.calls, [])  # nothing moved
        self.assertIn("between -170", t.status()["last_error"])
        self.assertFalse(t.on_target())

    def test_on_target_requires_alignment_fresh_reading_and_idle_apu(self):
        t = self.start()
        t.on_reading(reading())
        command = t.status()["last_command"]
        self.assertIsNotNone(command)

        self.ctrl.el = 30.0  # elevation is already at the default hold
        self.ctrl.az = command + 0.5
        self.assertTrue(t.on_target())
        self.assertTrue(t.status()["on_target"])

        self.ctrl.az = command + 5.0
        self.assertFalse(t.on_target())

        self.ctrl.az = command
        self.ctrl.busy = True
        self.assertFalse(t.on_target())
        self.ctrl.busy = False

        t.last_reading_at -= df_tracker.READING_STALE_S + 1
        self.assertFalse(t.on_target())

    def test_on_target_checks_elevation_when_set(self):
        t = self.start(el_target=20.0)
        t.on_reading(reading())
        self.ctrl.az = t.status()["last_command"]
        self.ctrl.el = 0.0
        self.assertFalse(t.on_target())
        self.ctrl.el = 19.5
        self.assertTrue(t.on_target())

    def test_stopped_tracker_is_never_on_target(self):
        t = self.start()
        t.on_reading(reading())
        self.ctrl.el = 30.0
        self.ctrl.az = t.status()["last_command"]
        t.stop()
        self.assertFalse(t.on_target())

    def test_single_axis_status_has_no_on_target(self):
        self.assertIsNone(DFApuTracker("a").status()["on_target"])


if __name__ == "__main__":
    unittest.main()
