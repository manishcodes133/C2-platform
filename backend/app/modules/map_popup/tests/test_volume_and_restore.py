"""Volume filter (min severity, max age, exclusions) and restore hard caps."""

import asyncio
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import app.models  # noqa: F401  full model registry
import app.modules.vms.models  # noqa: F401
from app.models import Alert
from app.modules.map_popup.config import settings
from app.modules.map_popup.services import popup_alerts
from app.modules.map_popup.services.location import ResolvedLocation
from app.modules.map_popup.services.nearest import CameraCandidate, RankedCamera
from app.modules.map_popup.services.popup_alerts import passes_volume_filter

NOW = datetime.now(timezone.utc)


def check(severity="HIGH", alert_type="INTRUSION", age_h=1.0):
    return passes_volume_filter(
        severity=severity, alert_type=alert_type, created_at=NOW - timedelta(hours=age_h), now=NOW
    )


class TestVolumeFilter(unittest.TestCase):
    def setUp(self):
        for name, value in (("min_severity", "HIGH"), ("max_age_hours", 24), ("excluded_alert_types", "")):
            p = patch.object(settings, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_defaults(self):
        self.assertEqual(
            (settings.min_severity, settings.max_age_hours, settings.restore_max_popups, settings.max_live_streams),
            ("HIGH", 24, 10, 4),
        )

    def test_min_severity(self):
        self.assertTrue(check("CRITICAL"))
        self.assertTrue(check("HIGH"))
        self.assertFalse(check("MEDIUM"))
        self.assertFalse(check("LOW"))
        self.assertFalse(check(None))

    def test_min_severity_is_configurable(self):
        with patch.object(settings, "min_severity", "medium"):
            self.assertTrue(check("MEDIUM"))
            self.assertFalse(check("LOW"))

    def test_max_age(self):
        self.assertTrue(check(age_h=23.9))
        self.assertFalse(check(age_h=24.1))
        with patch.object(settings, "max_age_hours", 1):
            self.assertFalse(check(age_h=2))

    def test_exclusion_list(self):
        self.assertTrue(check(alert_type="CROWD_DETECTED"))
        with patch.object(settings, "excluded_alert_types", "crowd_detected, TEMPERATURE"):
            self.assertFalse(check(alert_type="CROWD_DETECTED"))
            self.assertFalse(check(alert_type="temperature"))
            self.assertTrue(check(alert_type="INTRUSION"))

    def test_missing_timestamp_rejected(self):
        self.assertFalse(passes_volume_filter(severity="HIGH", alert_type="X", created_at=None))


def _alert_row(i, severity="HIGH", age_h=1.0, alert_type="INTRUSION"):
    a = Alert(
        id=uuid.uuid4(), alert_name=f"a{i}", alert_type=alert_type, severity=severity, status="NEW",
        description="", created_at=NOW - timedelta(minutes=i), other=None, asset_id=None,
    )
    a.created_at = NOW - timedelta(hours=age_h, minutes=i)
    return (a, 12.9, 77.6)


def _ranked(n):
    return [
        RankedCamera(CameraCandidate(id=str(uuid.uuid4()), name=f"c{i}", status="online", lat=12.9, lon=77.6), "distance", 10.0 * i)
        for i in range(n)
    ]


class FakeDB:
    """execute() #1 -> alert rows, #2 -> tracking rows; scalar() -> the uncapped counts."""

    def __init__(self, alert_rows, tracking_rows=()):
        self._results = [list(alert_rows), list(tracking_rows)]
        self._counts = [len(self._results[0]), len(self._results[1])]

    async def scalar(self, _query):
        return self._counts.pop(0)

    async def execute(self, _query):
        r = MagicMock()
        r.all.return_value = self._results.pop(0)
        return r


def restore(rows, cams_per_alert=2):
    location = ResolvedLocation(12.9, 77.6, None, None, "alert")
    nearest = AsyncMock(side_effect=lambda db, alert: (location, _ranked(cams_per_alert)))
    with patch.object(popup_alerts, "alert_nearest_cameras", nearest):
        return asyncio.run(popup_alerts.list_unacknowledged_popups(FakeDB(rows)))


class TestRestoreCaps(unittest.TestCase):
    def setUp(self):
        for name, value in (
            ("min_severity", "HIGH"), ("max_age_hours", 24), ("excluded_alert_types", ""),
            ("restore_max_popups", 10), ("max_live_streams", 4),
        ):
            p = patch.object(settings, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_popup_hard_cap(self):
        result = restore([_alert_row(i) for i in range(25)])
        self.assertEqual(len(result["alerts"]), 10)
        self.assertEqual(result["limits"]["max_popups"], 10)

    def test_total_counts_every_qualifying_alert_not_just_the_capped_list(self):
        result = restore([_alert_row(i) for i in range(25)])
        self.assertEqual(len(result["alerts"]), 10)
        self.assertEqual(result["total"], 25)

    def test_live_stream_hard_cap(self):
        result = restore([_alert_row(i) for i in range(10)], cams_per_alert=2)
        cams = [c for a in result["alerts"] for c in a["cameras"]]
        self.assertEqual(len(cams), 20)  # cameras still listed...
        self.assertEqual(sum(c["live_allowed"] for c in cams), 4)  # ...but only 4 may stream
        self.assertTrue(all(c["live_allowed"] for c in result["alerts"][0]["cameras"]))  # newest first
        self.assertFalse(any(c["live_allowed"] for c in result["alerts"][-1]["cameras"]))

    def test_restore_applies_the_volume_filter(self):
        rows = [
            _alert_row(1, "CRITICAL"),
            _alert_row(2, "MEDIUM"),                      # too low
            _alert_row(3, "HIGH", age_h=48),              # too old
            _alert_row(4, "HIGH", alert_type="CROWD_DETECTED"),
        ]
        with patch.object(settings, "excluded_alert_types", "CROWD_DETECTED"):
            result = restore(rows)
        self.assertEqual([a["alert_name"] for a in result["alerts"]], ["a1"])

    def test_location_unknown_flag_and_no_tokens(self):
        unknown = ResolvedLocation(None, None, None, None, None)
        nearest = AsyncMock(return_value=(unknown, []))
        with patch.object(popup_alerts, "alert_nearest_cameras", nearest):
            result = asyncio.run(popup_alerts.list_unacknowledged_popups(FakeDB([_alert_row(1)])))
        alert = result["alerts"][0]
        self.assertTrue(alert["location_unknown"])
        self.assertIsNone(alert["location"])
        self.assertEqual(alert["cameras"], [])

    def test_restore_payload_has_no_tokens_or_urls(self):
        result = restore([_alert_row(1)])
        text = str(result)
        for forbidden in ("token", "rtsp", "whep", "hls", "password"):
            self.assertNotIn(forbidden, text.lower())


def _cam(cid, status="online"):
    return RankedCamera(CameraCandidate(id=cid, name=cid, status=status, lat=12.9, lon=77.6), "distance", 10.0)


def restore_with(rows, cams_by_alert_name):
    """Restore with a specific camera list per alert (keyed by alert_name)."""
    location = ResolvedLocation(12.9, 77.6, None, None, "alert")
    nearest = AsyncMock(side_effect=lambda db, alert: (location, cams_by_alert_name[alert["alert_name"]]))
    with patch.object(popup_alerts, "alert_nearest_cameras", nearest):
        return asyncio.run(popup_alerts.list_unacknowledged_popups(FakeDB(rows)))


def live_flags(result):
    return {a["alert_name"]: {c["camera_id"]: c["live_allowed"] for c in a["cameras"]} for a in result["alerts"]}


class TestLiveAllowedUniqueCameras(unittest.TestCase):
    def setUp(self):
        for name, value in (
            ("min_severity", "HIGH"), ("max_age_hours", 24), ("excluded_alert_types", ""),
            ("restore_max_popups", 10), ("max_live_streams", 2),
        ):
            p = patch.object(settings, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_same_camera_under_many_alerts_is_allowed_everywhere_and_counts_once(self):
        rows = [_alert_row(i) for i in range(5)]
        cams = {f"a{i}": [_cam("cam-shared"), _cam(f"cam-{i}")] for i in range(5)}
        flags = live_flags(restore_with(rows, cams))
        for i in range(5):
            self.assertTrue(flags[f"a{i}"]["cam-shared"], f"a{i}")  # allowed in all of them
        # cap is 2 unique cameras: the shared one + the first alert's own camera
        allowed = {c for f in flags.values() for c, ok in f.items() if ok}
        self.assertEqual(allowed, {"cam-shared", "cam-0"})
        self.assertFalse(flags["a1"]["cam-1"])

    def test_cap_counts_unique_cameras_not_slots(self):
        rows = [_alert_row(i) for i in range(4)]
        cams = {f"a{i}": [_cam("x"), _cam("y")] for i in range(4)}  # 8 slots, 2 unique cameras
        flags = live_flags(restore_with(rows, cams))
        self.assertTrue(all(ok for f in flags.values() for ok in f.values()))

    def test_severity_order_then_newest_first(self):
        rows = [
            _alert_row(1, "HIGH"),            # newest
            _alert_row(2, "HIGH"),
            _alert_row(30, "CRITICAL"),       # oldest, but highest severity
        ]
        cams = {"a1": [_cam("c1")], "a2": [_cam("c2")], "a30": [_cam("c30")]}
        result = restore_with(rows, cams)
        self.assertEqual([a["alert_name"] for a in result["alerts"]], ["a30", "a1", "a2"])
        flags = live_flags(result)
        self.assertTrue(flags["a30"]["c30"])   # CRITICAL is not starved by newer HIGH alerts
        self.assertTrue(flags["a1"]["c1"])     # then newest HIGH
        self.assertFalse(flags["a2"]["c2"])    # cap of 2 unique cameras reached

    def test_offline_cameras_are_never_allowed_and_do_not_use_a_slot(self):
        rows = [_alert_row(1), _alert_row(2)]
        cams = {"a1": [_cam("off", "offline"), _cam("err", "error"), _cam("on1")], "a2": [_cam("on2"), _cam("off", "offline")]}
        flags = live_flags(restore_with(rows, cams))
        self.assertFalse(flags["a1"]["off"])
        self.assertFalse(flags["a1"]["err"])
        self.assertFalse(flags["a2"]["off"])
        self.assertTrue(flags["a1"]["on1"])
        self.assertTrue(flags["a2"]["on2"])  # offline cameras did not consume the 2 slots

    def test_zero_cap_allows_nothing(self):
        with patch.object(settings, "max_live_streams", 0):
            flags = live_flags(restore_with([_alert_row(1)], {"a1": [_cam("c")]}))
        self.assertFalse(flags["a1"]["c"])

    def test_response_shape_is_unchanged(self):
        result = restore_with([_alert_row(1)], {"a1": [_cam("c")]})
        self.assertEqual(set(result), {"alerts", "total", "limits"})
        self.assertEqual(set(result["alerts"][0]["cameras"][0]),
                         {"camera_id", "name", "status", "distance_m", "match", "lat", "lon", "live_allowed"})
        self.assertEqual(set(result["limits"]), {"max_popups", "max_live_streams", "min_severity", "max_age_hours"})


if __name__ == "__main__":
    unittest.main()
