import unittest
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

# See test_walker.py — full model registry needed before instantiating any
# mapped class (app.models.VMSCamera -> "VMSCameraEvent" string relationship).
import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.access_control.models.event import (
    RESULT_DENIED,
    RESULT_FORCED,
    RESULT_GRANTED,
    RESULT_TAILGATE,
    SOURCE_FACECHK,
    SOURCE_FACECHK_INTRUDER,
)
from app.modules.rule_engine.engine.normalizers import (
    normalize_access_event,
    normalize_alert_created_event,
    normalize_device_offline_event,
    normalize_vms_event,
)


def _access_event(result, source=SOURCE_FACECHK, door_id=None):
    return SimpleNamespace(
        id=uuid.uuid4(),
        result=result,
        source=source,
        occurred_at=datetime.now(timezone.utc),
        door_id=door_id,
        employee_name="Jane Doe",
        employee_code="E123",
        door_name="Reception",
        zone_name="Zone 1",
        device_name="reception-reader",
        method="FACE",
    )


class TestNormalizeAccessEvent(unittest.TestCase):
    def test_denied_maps_to_access_denied(self):
        event = normalize_access_event(_access_event(RESULT_DENIED))
        self.assertEqual(event.type, "access.denied")
        self.assertEqual(event.payload["reason"], "access_denied")

    def test_forced_maps_to_access_forced(self):
        event = normalize_access_event(_access_event(RESULT_FORCED))
        self.assertEqual(event.type, "access.forced")

    def test_tailgate_maps_to_access_tailgate(self):
        event = normalize_access_event(_access_event(RESULT_TAILGATE))
        self.assertEqual(event.type, "access.tailgate")

    def test_granted_maps_to_access_granted(self):
        event = normalize_access_event(_access_event(RESULT_GRANTED))
        self.assertEqual(event.type, "access.granted")

    def test_intruder_source_maps_to_face_intruder_detected_with_unknown_face_reason(self):
        event = normalize_access_event(_access_event(RESULT_DENIED, source=SOURCE_FACECHK_INTRUDER))
        self.assertEqual(event.type, "face.intruder_detected")
        self.assertEqual(event.payload["reason"], "unknown_face")

    def test_door_id_becomes_device_id(self):
        door_id = uuid.uuid4()
        event = normalize_access_event(_access_event(RESULT_DENIED, door_id=door_id))
        self.assertEqual(event.device_id, door_id)


class TestNormalizeDeviceOfflineEvent(unittest.TestCase):
    def test_maps_to_device_offline_with_device_id(self):
        door = SimpleNamespace(id=uuid.uuid4(), name="Reception Door", last_seen_at=None)
        event = normalize_device_offline_event(door)
        self.assertEqual(event.type, "device.offline")
        self.assertEqual(event.device_id, door.id)


class TestNormalizeVmsEvent(unittest.TestCase):
    def _payload(self, event_name=None, alert_type=None, camera_id=None):
        return SimpleNamespace(
            event_id="evt-1",
            event_name=event_name,
            alert_type=alert_type,
            camera_id=camera_id,
            camera_name="Cam 1",
            severity="HIGH",
            description="test",
        )

    def test_motion_event_name_maps_to_vms_motion_detected(self):
        event = normalize_vms_event(self._payload(event_name="Motion Detection"))
        self.assertEqual(event.type, "vms.motion_detected")

    def test_offline_event_name_maps_to_vms_camera_offline(self):
        event = normalize_vms_event(self._payload(event_name="Camera Offline"))
        self.assertEqual(event.type, "vms.camera_offline")

    def test_unrecognized_name_gets_stable_namespaced_slug(self):
        event = normalize_vms_event(self._payload(event_name="Tamper Alert!"))
        self.assertEqual(event.type, "vms.tamper_alert")

    def test_non_uuid_camera_id_does_not_crash_and_leaves_device_id_none(self):
        event = normalize_vms_event(self._payload(event_name="Motion", camera_id="provider-cam-42"))
        self.assertIsNone(event.device_id)

    def test_uuid_camera_id_becomes_device_id(self):
        cam_id = uuid.uuid4()
        event = normalize_vms_event(self._payload(event_name="Motion", camera_id=str(cam_id)))
        self.assertEqual(event.device_id, cam_id)


def _alert_data(**overrides):
    base = {
        "id": str(uuid.uuid4()),
        "asset_id": str(uuid.uuid4()),
        "alert_name": "PIDS Alarm",
        "alert_type": "PIDS",
        "severity": "HIGH",
        "status": "NEW",
        "description": "Fence breach detected",
        "latitude": 12.9,
        "longitude": 77.6,
        "other": None,
    }
    base.update(overrides)
    return base


class TestNormalizeAlertCreatedEvent(unittest.TestCase):
    def test_field_mapping(self):
        alert_data = _alert_data()
        other = {"pids_alarm_id": "alarm-1", "sector": "north", "secret_internal_field": "must-not-leak"}

        event = normalize_alert_created_event(alert_data, other)

        self.assertIsNotNone(event)
        self.assertEqual(event.type, "alert.created")
        self.assertEqual(event.id, f"alert-created-{alert_data['id']}")
        self.assertEqual(event.device_id, uuid.UUID(alert_data["asset_id"]))
        self.assertEqual(event.payload["alert_id"], alert_data["id"])
        self.assertEqual(event.payload["alert_type"], "PIDS")
        self.assertEqual(event.payload["alert_name"], "PIDS Alarm")
        self.assertEqual(event.payload["severity"], "HIGH")
        self.assertEqual(event.payload["description"], "Fence breach detected")
        self.assertEqual(event.payload["module"], "PIDS")
        self.assertEqual(event.payload["asset_id"], alert_data["asset_id"])
        self.assertEqual(event.payload["latitude"], 12.9)
        self.assertEqual(event.payload["longitude"], 77.6)
        # Only the allowlisted keys from `other` are copied onto the event.
        self.assertEqual(event.payload["pids_alarm_id"], "alarm-1")
        self.assertEqual(event.payload["sector"], "north")
        self.assertNotIn("secret_internal_field", event.payload)

    def test_missing_location_does_not_crash(self):
        alert_data = _alert_data(latitude=None, longitude=None)

        event = normalize_alert_created_event(alert_data, None)

        self.assertIsNotNone(event)
        self.assertIsNone(event.payload["latitude"])
        self.assertIsNone(event.payload["longitude"])
        self.assertIsNone(event.building_id)
        self.assertIsNone(event.floor_id)

    def test_access_control_alert_type_is_excluded(self):
        alert_data = _alert_data(alert_type="ACCESS_CONTROL")

        event = normalize_alert_created_event(alert_data, {"result": "DENIED"})

        self.assertIsNone(event)

    def test_mqtt_vms_alert_is_excluded_regardless_of_alert_type(self):
        # VMS's alert_type is dynamic (CROWD_DETECTED, an arbitrary sanitized
        # raw type, ...) so the exclusion must key off other.source, not a
        # fixed alert_type list. MQTT alerts already produce a vms.* event.
        alert_data = _alert_data(alert_type="SOMETHING_UNUSUAL_FROM_A_CAMERA")

        event = normalize_alert_created_event(alert_data, {"source": "VMS CAMERA", "transport": "MQTT"})

        self.assertIsNone(event)

    def test_rest_vms_alert_is_emitted_once(self):
        alert_data = _alert_data(alert_type="CROWD_DETECTED")

        event = normalize_alert_created_event(alert_data, {"source": "VMS CAMERA", "transport": "API"})

        self.assertIsNotNone(event)
        self.assertEqual(event.type, "alert.created")
        self.assertEqual(event.id, f"alert-created-{alert_data['id']}")

    def test_vms_alert_with_missing_or_unknown_transport_is_excluded(self):
        alert_data = _alert_data(alert_type="CROWD_DETECTED")

        self.assertIsNone(normalize_alert_created_event(alert_data, {"source": "VMS CAMERA"}))
        self.assertIsNone(normalize_alert_created_event(alert_data, {"source": "VMS CAMERA", "transport": None}))
        self.assertIsNone(normalize_alert_created_event(alert_data, {"source": "VMS CAMERA", "transport": "WEIRD"}))

    def test_access_control_excluded_even_with_rest_transport(self):
        event = normalize_alert_created_event(
            _alert_data(alert_type="ACCESS_CONTROL"), {"source": "VMS CAMERA", "transport": "API"}
        )
        self.assertIsNone(event)

    def test_rule_created_vms_rest_alert_still_skipped(self):
        event = normalize_alert_created_event(
            _alert_data(), {"source": "rule_engine", "origin_rule_id": "r1", "transport": "API"}
        )
        self.assertIsNone(event)

    def test_rule_created_alert_via_source_is_excluded(self):
        alert_data = _alert_data(alert_type="RULE_ENGINE")

        event = normalize_alert_created_event(alert_data, {"source": "rule_engine", "origin_rule_id": "rule-1"})

        self.assertIsNone(event)

    def test_rule_created_alert_via_origin_rule_id_alone_is_excluded(self):
        alert_data = _alert_data()

        event = normalize_alert_created_event(alert_data, {"origin_rule_id": str(uuid.uuid4())})

        self.assertIsNone(event)

    def test_a_plain_pids_alert_is_not_excluded(self):
        event = normalize_alert_created_event(_alert_data(alert_type="PIDS"), {"source": "N/A"})
        self.assertIsNotNone(event)


if __name__ == "__main__":
    unittest.main()
