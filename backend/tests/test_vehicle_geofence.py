"""Phase 5B item 7 — the polygon geofence EXIT branch used to reuse a stale
``fence`` loop variable left over from the ENTRY loop (or crash with a
NameError when nothing had entered that cycle), and always labelled the
alert text "Geofence Entry"/"entered" even for an exit. See
app.services.vehicle_tcp_server._check_geofences.
"""

import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.services import vehicle_tcp_server as vts


def _fence_row(fid, name, severity, alert_on_entry=True, alert_on_exit=True):
    return SimpleNamespace(
        id=fid, name=name, severity=severity,
        alert_on_entry=alert_on_entry, alert_on_exit=alert_on_exit,
    )


def _db_returning(rows):
    db = MagicMock()
    query_result = MagicMock()
    query_result.fetchall.return_value = rows
    db.execute.return_value = query_result
    return db


class TestGeofenceExitUsesCorrectFence(unittest.TestCase):
    def setUp(self):
        # The service prints emoji status lines; on a console that is not UTF-8
        # (Windows cp1252, or a pipe) that print raises UnicodeEncodeError. The
        # output is irrelevant here, so silence it for the test.
        quiet = patch.object(vts, "print", create=True)
        quiet.start()
        self.addCleanup(quiet.stop)
        self.asset_id = "test-asset-exit-fix"
        for store in (vts._asset_geofence_state, vts._asset_geofence_meta, vts._last_geofence_check):
            store.pop(self.asset_id, None)

    def tearDown(self):
        for store in (vts._asset_geofence_state, vts._asset_geofence_meta, vts._last_geofence_check):
            store.pop(self.asset_id, None)

    def test_exit_alert_uses_the_exited_fences_own_name_and_severity(self):
        fence_a = _fence_row("fence-a", "Warehouse Perimeter", "CRITICAL")
        fence_b = _fence_row("fence-b", "Loading Dock", "LOW")

        with patch("app.core.websocket_manager.manager") as mock_manager:
            # Step 1: asset starts out inside fence A only.
            vts._check_geofences(_db_returning([fence_a]), self.asset_id, 1.0, 2.0, "Truck 1")
            vts._last_geofence_check.pop(self.asset_id, None)  # past the throttle window

            # Step 2: asset is now inside fence B only -> A exits and B
            # enters in the SAME call. This is exactly the scenario that
            # used to leak fence B's data onto fence A's EXIT alert.
            db2 = _db_returning([fence_b])
            vts._check_geofences(db2, self.asset_id, 1.1, 2.1, "Truck 1")

            exit_alerts = [
                c.args[0]["data"]
                for c in mock_manager.send_from_thread.call_args_list
                if c.args[0]["data"]["violation_type"] == "EXIT"
            ]
            self.assertEqual(len(exit_alerts), 1)
            self.assertEqual(exit_alerts[0]["geofence_name"], "Warehouse Perimeter")
            self.assertEqual(exit_alerts[0]["severity"], "CRITICAL")

            exit_insert_params = [
                c.args[1] for c in db2.execute.call_args_list
                if len(c.args) > 1 and isinstance(c.args[1], dict) and c.args[1].get("alert_type") == "GEOFENCE_EXIT"
            ]
            self.assertEqual(len(exit_insert_params), 1)
            params = exit_insert_params[0]
            self.assertEqual(params["severity"], "CRITICAL")
            self.assertIn("Warehouse Perimeter", params["alert_name"])
            self.assertIn("Geofence Exit", params["alert_name"])
            self.assertIn("exited", params["description"])
            self.assertNotIn("Entry", params["alert_name"])
            self.assertNotIn("entered", params["description"])

    def test_exit_falls_back_to_a_generic_label_when_meta_was_never_recorded(self):
        # Simulates a server restart: the in-memory meta cache never saw
        # this fence get entered, only that the asset is no longer in it.
        vts._asset_geofence_state[self.asset_id] = {"fence-unknown"}

        with patch("app.core.websocket_manager.manager") as mock_manager:
            vts._check_geofences(_db_returning([]), self.asset_id, 1.0, 2.0, "Truck 2")

            exit_alert = mock_manager.send_from_thread.call_args_list[0].args[0]["data"]
            self.assertEqual(exit_alert["geofence_name"], "Zone")
            self.assertEqual(exit_alert["severity"], "MEDIUM")


if __name__ == "__main__":
    unittest.main()
