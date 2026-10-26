"""The Field picker must list the payload keys real events carry: no more
(a rule on a key that never exists can never match) and no less. Compares
engine.fields against what engine.normalizers actually produce."""
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

from app.modules.rule_engine.engine import normalizers
from app.modules.rule_engine.engine.fields import (
    ALLOWED_FIELD_PREFIXES,
    fields_for_event,
    is_field_path_allowed,
)


def _picker_payload_keys(event_type):
    return {f[0][len("payload."):] for f in fields_for_event(event_type) if f[0].startswith("payload.")}


def _access_event(result, source="facechk"):
    return SimpleNamespace(
        id=uuid4(), result=result, source=source, employee_name="E", employee_code="C", door_name="D",
        zone_name="Z", device_name="R", method="FACE", occurred_at=datetime.now(timezone.utc), door_id=uuid4(),
    )


class TestPickerMatchesRealPayloads(unittest.TestCase):
    def test_access_events(self):
        cases = {
            "access.granted": _access_event("GRANTED"),
            "access.denied": _access_event("DENIED"),
            "access.forced": _access_event("FORCED"),
            "access.tailgate": _access_event("TAILGATE"),
            "face.intruder_detected": _access_event("DENIED", source="facechk_intruder"),
        }
        for expected_type, raw in cases.items():
            event = normalizers.normalize_access_event(raw)
            self.assertEqual(event.type, expected_type)
            self.assertEqual(set(event.payload), _picker_payload_keys(expected_type), expected_type)

    def test_unregistered_result_is_an_intruder_with_reason(self):
        event = normalizers.normalize_access_event(_access_event("UNREGISTERED"))
        self.assertEqual(event.type, "face.intruder_detected")
        self.assertEqual(set(event.payload), _picker_payload_keys("face.intruder_detected"))
        self.assertEqual(event.payload["reason"], "unregistered")

    def test_denied_reason_value_is_access_denied(self):
        self.assertEqual(normalizers.normalize_access_event(_access_event("DENIED")).payload["reason"], "access_denied")

    def test_device_offline(self):
        door = SimpleNamespace(id=uuid4(), name="Door", last_seen_at=datetime.now(timezone.utc))
        event = normalizers.normalize_device_offline_event(door)
        self.assertEqual(set(event.payload), _picker_payload_keys("device.offline"))

    def test_vms(self):
        raw = SimpleNamespace(
            event_name="ANPR", alert_type="ANPR", camera_id="4", camera_name="c", severity="HIGH", description="d",
            event_id=None, timestamp="2026-10-06T15:24:23+05:30", task_name="CUSTOM_TASK", raw_data={"recNo": 1},
            raw_payload="{}", i2v_metadata={"PlateNumber": "DL3SED3857", "SpeedViolated": "true"},
        )
        camera = {"id": str(uuid4()), "asset_id": str(uuid4()), "name": "Anpr_test", "status": "online", "lat": 1.0, "lon": 2.0}
        event = normalizers.normalize_vms_event(raw, camera)
        self.assertEqual(event.type, "vms.event")
        self.assertEqual(set(event.payload), _picker_payload_keys("vms.event"))

    def test_alert_created_base_keys_and_optional_module_keys(self):
        alert = {"id": "1", "alert_type": "PIDS", "alert_name": "n", "severity": "HIGH", "description": "d",
                 "asset_id": None, "latitude": 1.0, "longitude": 2.0}
        base = normalizers.normalize_alert_created_event(alert, {})
        picker = _picker_payload_keys("alert.created")
        self.assertEqual(set(base.payload), picker - set(normalizers.ALERT_CREATED_OTHER_ALLOWLIST))
        everything = normalizers.normalize_alert_created_event(
            alert, {k: "x" for k in normalizers.ALERT_CREATED_OTHER_ALLOWLIST}
        )
        self.assertEqual(set(everything.payload), picker)

    def test_picker_never_offers_keys_that_real_events_lack(self):
        for gone in ("user_id", "door_id", "confidence"):
            for event_type in ("access.denied", "access.forced", "access.tailgate", "face.intruder_detected"):
                self.assertNotIn(gone, _picker_payload_keys(event_type))

    def test_every_picker_path_is_allowed_and_old_paths_stay_valid(self):
        for event_type in ("access.denied", "face.intruder_detected", "alert.created", "vms.motion_detected"):
            for path, _, _ in fields_for_event(event_type):
                self.assertTrue(is_field_path_allowed(path), path)
        # Saved rules may still reference keys no longer offered: the allowlist is by prefix.
        for legacy in ("payload.user_id", "payload.door_id", "payload.confidence", "payload.zone"):
            self.assertTrue(is_field_path_allowed(legacy))
        self.assertIn("payload.", ALLOWED_FIELD_PREFIXES)


if __name__ == "__main__":
    unittest.main()
