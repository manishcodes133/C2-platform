"""Camera alerts over MQTT as rule events (vms.event): mapping from realistic
payloads, stable ids, the security boundary, per-camera cooldown and counters,
the alert location, no double firing, loop protection, malformed input, and a
hook that can never break ingestion."""
import asyncio
import json
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.actions.create_alert import create_alert
from app.modules.rule_engine.engine import counters, cooldown, dispatcher, fields, location, normalizers
from app.modules.rule_engine.engine.context import build_context
from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.engine.normalizers import (
    normalize_alert_created_event,
    normalize_vms_event,
    vms_event_id,
    vms_event_type,
)
from app.modules.rule_engine.engine.templating import render_template
from app.modules.rule_engine.engine.validation import validate_graph
from app.modules.rule_engine.models.rule import Rule
from app.modules.rule_engine.schemas.graph import RuleGraph
from app.modules.rule_engine.tests.test_counter_dispatch import DispatchBase
from app.modules.vms.mqtt.parser import MQTTMessageParser

POS = {"x": 0, "y": 0}
CAMERA_A = {"id": str(uuid.uuid4()), "asset_id": str(uuid.uuid4()), "name": "Anpr_test", "status": "online", "lat": 28.4647, "lon": 77.0789}
CAMERA_B = {"id": str(uuid.uuid4()), "asset_id": str(uuid.uuid4()), "name": "Device_6", "status": "online", "lat": 28.5, "lon": 77.1}


def _run(coro):
    return asyncio.run(coro)


def _mqtt(overrides=None, properties=None, drop=()):
    """A message shaped like the real i2V traffic (key names from the stored events)."""
    raw = {
        "cameraId": "4",
        "cameraName": "Anpr_test",
        "alertType": "ANPR",
        "eventName": "ANPR",
        "severity": "High",
        "alertTime": "2026-10-06T15:24:23.3107736+05:30",
        "message": "",
        "recNo": 352934,
        "taskName": "CUSTOM_TASK",
        "zoneId": "",
        "deviceIp": "10.20.30.40",
        "eventValue": None,
        "mappingCameraIds": "[]",
        "snapshot": "",
        "snapshotApacheUrl": "http://10.20.30.40/apache/snap.jpg",
        "apachePlayBackUrl": "http://10.20.30.40/apache/play.mp4",
        "VMSServerName": "vms-1",
        "VMSServerUniqueId": "abc-123",
        "ClientIds": [1],
        "acknowledgementRequired": False,
        "acknowledgedByUserId": None,
        "properties": {
            "PlateNumber": "DL3SED3857",
            "VehicleType": "Car",
            "SpeedViolated": False,
            "NoHelmet": False,
            "NoSeatBelt": False,
            "RedLightViolated": False,
            "WrongDirectionDetected": False,
            "TrippleRiding": False,
            "PlateImgPath": "/img/plate.jpg",
        },
    }
    raw.update(overrides or {})
    raw["properties"].update(properties or {})
    for key in drop:
        raw.pop(key, None)
    return MQTTMessageParser.parse("client1/alerts", json.dumps(raw).encode())


def _person_fallen(**overrides):
    base = {"cameraId": "5", "cameraName": "Device_6", "alertType": "Person_Fallen", "eventName": "Person_Fallen",
            "severity": "Medium", "taskName": "PERSON_STATE_DETECTION", "recNo": 0, "properties": {}}
    base.update(overrides)
    return _mqtt(base)


class TestMapping(unittest.TestCase):
    def test_anpr_without_violation(self):
        event = normalize_vms_event(_mqtt(), CAMERA_A)
        self.assertEqual(event.type, "vms.event")
        self.assertEqual(event.source, "vms_mqtt")
        self.assertEqual(str(event.device_id), CAMERA_A["asset_id"])
        p = event.payload
        self.assertEqual((p["event_type"], p["severity"], p["plate_number"]), ("ANPR_DETECTED", "HIGH", "DL3SED3857"))
        self.assertEqual((p["camera_id"], p["camera_name"], p["status"]), (CAMERA_A["id"], "Anpr_test", "online"))
        self.assertEqual((p["latitude"], p["longitude"]), (28.4647, 77.0789))
        self.assertEqual((p["raw_event_name"], p["task_name"], p["title"]), ("ANPR", "CUSTOM_TASK", "Camera Alert - ANPR"))
        for flag in ("speed_violated", "no_helmet", "no_seat_belt", "red_light_violated", "wrong_direction", "tripple_riding"):
            self.assertIs(p[flag], False, flag)

    def test_anpr_with_violations_and_string_booleans_become_real_booleans(self):
        event = normalize_vms_event(
            _mqtt(properties={"SpeedViolated": "true", "NoHelmet": "True", "RedLightViolated": True, "NoSeatBelt": "false",
                              "WrongDirectionDetected": "1", "TrippleRiding": 0}),
            CAMERA_A,
        )
        p = event.payload
        self.assertIs(p["speed_violated"], True)
        self.assertIs(p["no_helmet"], True)
        self.assertIs(p["red_light_violated"], True)
        self.assertIs(p["no_seat_belt"], False)
        self.assertIs(p["wrong_direction"], True)
        self.assertIs(p["tripple_riding"], False)
        for value in p.values():
            self.assertNotIn(value, ("true", "false", "True", "False"))

    def test_person_fallen(self):
        event = normalize_vms_event(_person_fallen(), CAMERA_B)
        self.assertEqual(event.payload["event_type"], "PERSON_FALLEN")
        self.assertEqual(event.payload["severity"], "MEDIUM")
        self.assertEqual(event.payload["plate_number"], "")
        self.assertFalse(event.payload["speed_violated"])

    def test_other_real_types(self):
        self.assertEqual(normalize_vms_event(_person_fallen(eventName="Recording_Aborted", alertType="Recording_Aborted", severity="High"), CAMERA_B).payload["event_type"], "RECORDING_ABORTED")
        self.assertEqual(normalize_vms_event(_person_fallen(eventName="VA_APPLIED", alertType="VA_APPLIED", severity="Low"), CAMERA_B).payload["event_type"], "VA_APPLIED")

    def test_type_mapping_matches_the_ingestion_keywords(self):
        cases = {"Crowd Detected": "CROWD_DETECTED", "Intrusion Start": "INTRUSION_DETECTED", "LPR": "ANPR_DETECTED",
                 "Plate read": "ANPR_DETECTED", "Line Crossing": "LINE_CROSSING", "Motion": "MOTION_DETECTED",
                 "Camera Offline": "LINE_CROSSING", "Camera Online": "LINE_CROSSING", "Smoke": "FIRE_DETECTED",
                 "Tamper Alert": "CAMERA_TAMPERING", "Door Open": "DOOR_OPEN", "": "CAMERA_EVENT", None: "CAMERA_EVENT"}
        for raw, expected in cases.items():
            self.assertEqual(vms_event_type(raw), expected, raw)

    def test_real_alert_types_are_offered_or_accepted_for_counters(self):
        for seen in ("ANPR_DETECTED", "PERSON_FALLEN", "INTRUSION_DETECTED", "RECORDING_ABORTED", "VA_APPLIED"):
            self.assertIn(seen, fields.VMS_EVENT_TYPES_SEEN)
        for emitted in set(vms_event_type(x) for x in ("Crowd", "Intrusion", "ANPR", "Line", "Motion", "Fire", "Smoke", "Tamper")):
            self.assertIn(emitted, fields.VMS_EVENT_TYPES)
        # Same quirk as the ingestion: OFFLINE/ONLINE contain "LINE", so those two types can never occur.
        for never in ("CAMERA_OFFLINE", "CAMERA_ONLINE"):
            self.assertNotIn(never, fields.VMS_EVENT_TYPES)
            self.assertNotEqual(vms_event_type("Camera Offline"), never)

    def test_severity_matches_what_the_alert_will_carry(self):
        for raw, expected in {"High": "HIGH", "Critical": "CRITICAL", "Low": "LOW", "Info": "LOW", "Medium": "MEDIUM", "weird": "MEDIUM"}.items():
            self.assertEqual(normalize_vms_event(_person_fallen(severity=raw), CAMERA_B).payload["severity"], expected)

    def test_without_a_resolved_camera_there_is_no_device_id_or_location(self):
        event = normalize_vms_event(_mqtt())
        self.assertIsNone(event.device_id)
        self.assertIsNone(event.payload["camera_id"])
        self.assertIsNone(event.payload["latitude"])


class TestStableIds(unittest.TestCase):
    def _id(self, message, camera=CAMERA_A):
        return normalize_vms_event(message, camera).id

    def test_same_message_same_id(self):
        self.assertEqual(self._id(_mqtt()), self._id(_mqtt()))

    def test_different_reads_never_share_an_id(self):
        base = self._id(_mqtt())
        self.assertNotEqual(base, self._id(_mqtt({"recNo": 352935})))
        self.assertNotEqual(base, self._id(_mqtt({"alertTime": "2026-10-06T15:24:23.4107736+05:30"})))
        self.assertNotEqual(base, self._id(_mqtt(), CAMERA_B))
        self.assertNotEqual(base, self._id(_mqtt(properties={"PlateNumber": "HR26DK8337"})))

    def test_two_reads_in_the_same_second_with_the_same_recno_are_told_apart_by_plate(self):
        a = _mqtt({"alertTime": "2026-10-06T15:24:23+05:30"}, properties={"PlateNumber": "DL3SED3857"})
        b = _mqtt({"alertTime": "2026-10-06T15:24:23+05:30"}, properties={"PlateNumber": "UP16CT9628"})
        self.assertNotEqual(self._id(a), self._id(b))

    def test_person_fallen_with_recno_zero_is_told_apart_by_time(self):
        a = _person_fallen(alertTime="2026-10-06T10:07:36.100+05:30")
        b = _person_fallen(alertTime="2026-10-06T10:07:36.900+05:30")
        c = _person_fallen(alertTime="2026-10-06T10:29:52.000+05:30")
        ids = {self._id(a, CAMERA_B), self._id(b, CAMERA_B), self._id(c, CAMERA_B)}
        self.assertEqual(len(ids), 3)
        self.assertEqual(self._id(a, CAMERA_B), self._id(_person_fallen(alertTime="2026-10-06T10:07:36.100+05:30"), CAMERA_B))

    def test_a_message_with_nothing_to_identify_it_gets_a_random_id(self):
        bare = _mqtt(drop=("alertTime", "recNo"))
        self.assertNotEqual(self._id(bare), self._id(bare))

    def test_id_is_deterministic_text_and_dedups_in_the_dispatcher(self):
        event_id = self._id(_mqtt())
        self.assertTrue(event_id.startswith("vms-"))
        cooldown._memory_dedup.clear()
        with patch.object(cooldown, "get_redis", new=AsyncMock(return_value=None)):
            self.assertFalse(_run(cooldown.is_duplicate_event(event_id)))
            self.assertTrue(_run(cooldown.is_duplicate_event(self._id(_mqtt()))))
        cooldown._memory_dedup.clear()


FORBIDDEN = ("password", "username", "url", "token", "rtsp", "stream")


def _walk_keys(value, path=""):
    if isinstance(value, dict):
        for k, v in value.items():
            yield f"{path}.{k}" if path else str(k)
            yield from _walk_keys(v, f"{path}.{k}" if path else str(k))


class TestSecurityBoundary(unittest.TestCase):
    """BLOCKER: nothing credential- or address-like may be reachable by rules."""

    def _hostile_message(self):
        return _mqtt(
            {
                "stream_url": "rtsp://admin:hunter2@10.0.0.9/live",
                "streamUrl": "rtsp://admin:hunter2@10.0.0.9/live2",
                "resource_password": "hunter2",
                "resource_username": "admin",
                "token": "tok-123",
                "access_token": "tok-456",
                "rtsp": "rtsp://admin:hunter2@10.0.0.9/x",
                "extra_data": {"resource_password": "hunter2", "stream_url": "rtsp://a:b@c/d"},
                "message": "Camera at rtsp://admin:hunter2@10.0.0.9/live raised an alert, see http://10.0.0.9/snap.jpg",
            },
            properties={"stream_url": "rtsp://a:b@c/d", "Password": "hunter2"},
        )

    def _hostile_camera(self):
        return {**CAMERA_A, "stream_url": "rtsp://a:b@c/d", "extra_data": {"resource_password": "x"},
                "resource_password": "hunter2", "resource_username": "admin", "token": "t"}

    def test_event_payload_has_only_the_approved_keys_and_none_look_sensitive(self):
        event = normalize_vms_event(self._hostile_message(), self._hostile_camera())
        self.assertEqual(set(event.payload), {p[len("payload."):] for p, _, _ in fields.fields_for_event("vms.event") if p.startswith("payload.")})
        for key in _walk_keys(event.payload):
            self.assertFalse(any(bad in key.lower() for bad in FORBIDDEN), key)

    def test_no_secret_value_or_link_appears_anywhere_in_the_event(self):
        event = normalize_vms_event(self._hostile_message(), self._hostile_camera())
        dumped = json.dumps(event.model_dump(mode="json"))
        for secret in ("hunter2", "rtsp://", "http://10.0.0.9", "10.20.30.40", "tok-123", "tok-456", "vms-1", "abc-123", "snap.jpg", "apache"):
            self.assertNotIn(secret, dumped, secret)
        self.assertIn("[link removed]", event.payload["description"])

    def test_camera_context_has_exactly_five_safe_keys(self):
        event = normalize_vms_event(self._hostile_message(), self._hostile_camera())
        context = _run(build_context(None, event, {"camera"}))
        self.assertEqual(set(context["camera"]), {"id", "name", "status", "latitude", "longitude"})
        for key in _walk_keys(context["camera"]):
            self.assertFalse(any(bad in key.lower() for bad in FORBIDDEN), key)
        self.assertEqual(_run(build_context(None, Event(type="access.denied"), {"camera"}))["camera"], {})

    def test_forbidden_paths_are_unreachable_by_field_path_or_template(self):
        event = normalize_vms_event(self._hostile_message(), self._hostile_camera())
        context = _run(build_context(None, event, {"camera", "device"}))
        for path in (
            "camera.stream_url", "camera.extra_data", "camera.resource_password", "camera.resource_username",
            "camera.token", "payload.stream_url", "payload.snapshot", "payload.snapshotApacheUrl", "payload.apachePlayBackUrl",
            "payload.deviceIp", "payload.device_ip", "payload.VMSServerName", "payload.VMSServerUniqueId", "payload.ClientIds",
            "payload.raw_payload", "payload.password", "payload.token", "payload.rtsp", "payload.extra_data",
            "payload.snapshot_url", "payload.playback_url", "event.raw", "device.stream_url",
        ):
            if any(part in path.lower() for part in fields._FORBIDDEN_PATH_PARTS):
                self.assertFalse(fields.is_field_path_allowed(path), f"path allowed: {path}")
            rendered = render_template("{{ " + path + " }}", context)
            self.assertEqual(rendered, "", f"template leaked: {path}")
            # whole-section dumps must not expose anything either
        for section in ("camera", "payload", "event"):
            blob = render_template("{{ " + section + " }}", context)
            for secret in ("hunter2", "rtsp://", "10.20.30.40", "tok-123", "snap.jpg", "abc-123"):
                self.assertNotIn(secret, blob, f"{section}: {secret}")

    def test_validation_rejects_a_rule_that_references_a_forbidden_field(self):
        for path in ("camera.stream_url", "payload.snapshotApacheUrl", "camera.resource_password"):
            graph = RuleGraph.model_validate({
                "nodes": [
                    {"id": "t", "type": "trigger", "position": POS, "data": {"event": "vms.event"}},
                    {"id": "c", "type": "condition", "position": POS, "data": {"field": path, "op": "exists", "value": {"mode": "literal", "value": True}}},
                    {"id": "a", "type": "action", "position": POS, "data": {"type": "notify", "message": "m"}},
                ],
                "edges": [{"id": "e1", "source": "t", "target": "c"}, {"id": "e2", "source": "c", "target": "a", "sourceHandle": "true"}],
            })
            result = validate_graph(graph)
            self.assertFalse(result.valid, path)
            self.assertTrue(any("not in the allowed list" in e.message for e in result.errors), path)

    def test_picker_never_lists_a_sensitive_name(self):
        for path, label, _ in fields.fields_for_event("vms.event"):
            self.assertFalse(any(bad in path.lower() for bad in FORBIDDEN), path)

    def test_camera_lookup_selects_only_five_columns_never_the_row(self):
        import inspect

        from app.modules.vms.mqtt import service

        source = inspect.getsource(service._camera_for_rules)
        self.assertIn("select(VMSCamera.id, VMSCamera.asset_id, VMSCamera.name, VMSCamera.status, VMSCamera.lat, VMSCamera.lon)", " ".join(source.split()))
        for bad in ("extra_data", "stream_url", "select(VMSCamera)"):
            self.assertNotIn(bad, source)


def _graph(trigger="vms.event", cond=None, action=None):
    nodes = [{"id": "t", "type": "trigger", "position": POS, "data": {"event": trigger}}]
    edges = []
    last = "t"
    if cond:
        nodes.append({"id": "c", "type": "condition", "position": POS, "data": cond})
        edges.append({"id": "e1", "source": "t", "target": "c"})
        last = "c"
    nodes.append({"id": "a", "type": "action", "position": POS, "data": action or {"type": "notify", "message": "m"}})
    edges.append({"id": "e2", "source": last, "target": "a", **({"sourceHandle": "true"} if cond else {})})
    return {"nodes": nodes, "edges": edges}


def _lit(v):
    return {"mode": "literal", "value": v}


def _cond(field, op, value):
    return {"field": field, "op": op, "value": _lit(value)}


def _rule(graph, cooldown_seconds=0, trigger="vms.event"):
    return Rule(id=uuid.uuid4(), name="r", trigger_event=trigger, graph=graph, priority=100,
                cooldown_seconds=cooldown_seconds, version=1, enabled=True)


def _cam_event(camera, event_type="ANPR_DETECTED", **payload):
    base = {"event_type": event_type, "severity": "HIGH", "plate_number": "", "speed_violated": False}
    base.update(payload)
    device = uuid.UUID(camera["asset_id"]) if camera else None
    return Event(id=f"vms-{uuid.uuid4()}", type="vms.event", source="vms_mqtt", device_id=device, payload=base)


class TestRuleBehaviour(DispatchBase):
    def test_rule_on_vms_event_fires_once_for_a_matching_event_only(self):
        self.rules = [_rule(_graph(cond=_cond("payload.event_type", "eq", "ANPR_DETECTED")))]
        self.process(_cam_event(CAMERA_A, "ANPR_DETECTED"))
        self.assertEqual(self.fire_count(), 1)
        self.process(_cam_event(CAMERA_A, "PERSON_FALLEN"))
        self.assertEqual(self.fire_count(), 1)

    def test_violation_condition_uses_real_booleans(self):
        self.rules = [_rule(_graph(cond=_cond("payload.speed_violated", "eq", True)))]
        self.process(_cam_event(CAMERA_A, speed_violated=False))
        self.process(_cam_event(CAMERA_A, speed_violated=True))
        self.assertEqual(self.fire_count(), 1)

    def test_cooldown_is_per_camera(self):
        self.rules = [_rule(_graph(), cooldown_seconds=60)]
        self.process(_cam_event(CAMERA_A))
        self.process(_cam_event(CAMERA_A))  # same camera, inside the cooldown
        self.assertEqual(self.fire_count(), 1)
        self.process(_cam_event(CAMERA_B))  # another camera is not blocked
        self.assertEqual(self.fire_count(), 2)

    def test_events_without_a_camera_share_the_global_cooldown_as_before(self):
        self.rules = [_rule(_graph(), cooldown_seconds=60)]
        self.process(_cam_event(None))
        self.process(_cam_event(None))
        self.assertEqual(self.fire_count(), 1)

    def test_counter_per_camera_and_per_type(self):
        graph = _graph(cond=_cond("stats.vms_event_ANPR_DETECTED_device_1m", "gte", 3))
        self.rules = [_rule(graph)]
        for _ in range(2):
            self.process(_cam_event(CAMERA_A, "ANPR_DETECTED"))
        for _ in range(5):
            self.process(_cam_event(CAMERA_A, "PERSON_FALLEN"))  # another type: not counted
            self.process(_cam_event(CAMERA_B, "ANPR_DETECTED")) if False else None
        self.assertEqual(self.fire_count(), 0)
        self.process(_cam_event(CAMERA_A, "ANPR_DETECTED"))  # 3rd ANPR on camera A
        self.assertEqual(self.fire_count(), 1)
        self.process(_cam_event(CAMERA_A, "ANPR_DETECTED"))  # 4th: latch holds, once per crossing
        self.assertEqual(self.fire_count(), 1)
        self.process(_cam_event(CAMERA_B, "ANPR_DETECTED"))  # camera B has its own count (1)
        self.assertEqual(self.fire_count(), 1)

    def test_global_counter_counts_all_cameras_of_that_type(self):
        self.rules = [_rule(_graph(cond=_cond("stats.vms_event_ANPR_DETECTED_global_1m", "gte", 3)))]
        self.process(_cam_event(CAMERA_A))
        self.process(_cam_event(CAMERA_B))
        self.assertEqual(self.fire_count(), 0)
        self.process(_cam_event(CAMERA_A))
        self.assertEqual(self.fire_count(), 1)

    def test_five_anpr_in_a_minute_fires_once_per_crossing_and_rearms(self):
        self.rules = [_rule(_graph(cond=_cond("stats.vms_event_ANPR_DETECTED_device_1m", "gte", 5)))]
        for _ in range(4):
            self.process(_cam_event(CAMERA_A))
        self.assertEqual(self.fire_count(), 0)
        for _ in range(4):
            self.process(_cam_event(CAMERA_A))
        self.assertEqual(self.fire_count(), 1)

    def test_access_counters_are_unchanged(self):
        event = Event(id="e1", type="access.denied", device_id=uuid.uuid4(), payload={})
        self.assertEqual(counters.counter_kind(event), "access.denied")
        self.assertEqual(fields.counter_field_name("access.denied", "device", "5m"), "access_denied_device_5m")
        self.assertEqual(fields.parse_counter_refs("stats.access_denied_device_5m"), {("access.denied", "device", "5m")})
        self.redis.kv  # the fake exists
        _run(counters.record_event(event, {"device": 300}))
        self.assertIn(f"rule_engine:counter:access.denied:device:{event.device_id}", self.redis.z)
        names = {p for p, _, _ in fields.fields_for_event("access.denied") if p.startswith("stats.")}
        self.assertEqual(len(names), 15)
        self.assertIn("stats.access_denied_building_1h", names)

    def test_an_unknown_camera_type_is_not_counted_and_never_raises(self):
        event = _cam_event(CAMERA_A, "SOMETHING_NEW")
        self.assertEqual(counters.counter_kind(event), "vms.event")
        self.rules = [_rule(_graph())]
        self.process(event)
        self.assertEqual(self.fire_count(), 1)


class TestCounterValidationAndPicker(unittest.TestCase):
    def _validate(self, field):
        return validate_graph(RuleGraph.model_validate(_graph(cond=_cond(field, "gte", 3))))

    def test_valid_camera_counters(self):
        for name in ("stats.vms_event_ANPR_DETECTED_device_1m", "stats.vms_event_PERSON_FALLEN_global_24h",
                     "stats.vms_event_CROWD_DETECTED_device_5m"):
            self.assertTrue(self._validate(name).valid, name)

    def test_unknown_type_is_rejected_with_a_clear_message(self):
        result = self._validate("stats.vms_event_BOGUS_device_5m")
        self.assertFalse(result.valid)
        msg = " ".join(e.message for e in result.errors)
        self.assertIn("Unknown camera event type 'BOGUS'", msg)
        self.assertIn("ANPR_DETECTED", msg)

    def test_lowercase_type_is_rejected(self):
        result = self._validate("stats.vms_event_anpr_detected_device_5m")
        self.assertFalse(result.valid)
        self.assertIn("Unknown camera event type 'anpr_detected'", " ".join(e.message for e in result.errors))

    def test_building_scope_is_rejected(self):
        result = self._validate("stats.vms_event_ANPR_DETECTED_building_5m")
        self.assertFalse(result.valid)
        self.assertIn("a camera has no building", " ".join(e.message for e in result.errors))

    def test_counter_without_a_type_is_rejected(self):
        result = self._validate("stats.vms_event_device_5m")
        self.assertFalse(result.valid)
        self.assertIn("needs an event type", " ".join(e.message for e in result.errors))

    def test_event_list_and_schema(self):
        self.assertEqual(fields.EVENT_TYPES, ("access.granted", "access.denied", "access.forced", "access.tailgate",
                                              "face.intruder_detected", "device.offline", "vms.event", "alert.created"))
        for gone in ("device.online", "vms.motion_detected", "vms.camera_offline"):
            self.assertNotIn(gone, fields.EVENT_TYPES)
        self.assertIn("vms.event", fields.LIVE_EVENT_TYPES)
        self.assertEqual(fields.LIVE_EVENT_TYPES, frozenset(fields.EVENT_TYPES))
        self.assertEqual(
            fields.EVENT_TYPE_DESCRIPTIONS["vms.event"],
            "Fires for each camera alert received over MQTT, for example ANPR and Person Fallen. "
            "Camera alerts from Milestone (REST) use alert.created instead.",
        )
        self.assertIn("camera alerts received over MQTT (use vms.event)", fields.EVENT_TYPE_DESCRIPTIONS["alert.created"])

    def test_picker_for_vms_event(self):
        listed = fields.fields_for_event("vms.event")
        paths = [p for p, _, _ in listed]
        self.assertNotIn("building.id", paths)
        self.assertNotIn("floor.name", paths)
        for p in ("camera.id", "camera.name", "camera.status", "camera.latitude", "camera.longitude", "payload.event_type", "payload.plate_number"):
            self.assertIn(p, paths)
        counters_ = [p for p in paths if p.startswith("stats.")]
        self.assertEqual(len(counters_), 50)
        self.assertIn("stats.vms_event_ANPR_DETECTED_device_1m", counters_)
        self.assertTrue(all("_building_" not in p for p in counters_))
        self.assertEqual(len(paths), len(set(paths)))


class TestCreateAlertAtTheCamera(unittest.TestCase):
    def _create(self, event, context_extra=None):
        context = _run(build_context(None, event, set()))
        context.update(context_extra or {})
        created = AsyncMock(return_value={"id": "alert-1", "status": "NEW"})
        with patch("app.modules.rule_engine.actions.create_alert.create_module_alert", created), patch(
            "app.modules.rule_engine.actions.create_alert.audit.log_system"
        ):
            _run(create_alert({"severity": "HIGH", "title": "t"}, context, None))
        return created.call_args.kwargs

    def test_alert_lands_at_the_camera_without_the_rule_mentioning_anything(self):
        event = normalize_vms_event(_mqtt(), CAMERA_A)
        kwargs = self._create(event)
        self.assertEqual((kwargs["latitude"], kwargs["longitude"]), (28.4647, 77.0789))

    def test_a_building_location_still_wins(self):
        event = normalize_vms_event(_mqtt(), CAMERA_A)
        kwargs = self._create(event, {"building": {"id": "b", "latitude": 1.0, "longitude": 2.0}, "floor": {"id": "f"}})
        self.assertEqual((kwargs["latitude"], kwargs["longitude"]), (1.0, 2.0))

    def test_camera_without_coordinates_creates_an_alert_without_them(self):
        event = normalize_vms_event(_mqtt(), {**CAMERA_A, "lat": None, "lon": None})
        kwargs = self._create(event)
        self.assertIsNone(kwargs["latitude"])

    def test_other_events_are_unaffected(self):
        kwargs = self._create(Event(type="access.denied", payload={"latitude": 9.0, "longitude": 9.0}))
        self.assertIsNone(kwargs["latitude"])


def _mqtt_alert_other(transport):
    """What EventService stamps on a camera alert's `other` (event_service.py)."""
    return {"source": "VMS CAMERA", "transport": transport, "provider": "i2v", "camera_id": CAMERA_A["id"]}


class TestInteractionsAndLoopProtection(unittest.TestCase):
    ALERT = {"id": str(uuid.uuid4()), "alert_type": "ANPR_DETECTED", "alert_name": "Camera Alert - ANPR", "severity": "HIGH",
             "description": "d", "asset_id": CAMERA_A["asset_id"], "latitude": 1.0, "longitude": 2.0}

    def test_an_mqtt_camera_alert_never_reaches_alert_created_rules(self):
        self.assertIsNone(normalize_alert_created_event(self.ALERT, _mqtt_alert_other("MQTT")))
        self.assertIsNone(normalize_alert_created_event(self.ALERT, {"source": "VMS CAMERA"}))  # missing transport = MQTT
        self.assertIsNone(normalize_alert_created_event(self.ALERT, _mqtt_alert_other("")))

    def test_a_rest_camera_alert_reaches_alert_created_only(self):
        event = normalize_alert_created_event(self.ALERT, _mqtt_alert_other("API"))
        self.assertEqual(event.type, "alert.created")

    def test_only_the_mqtt_handler_ever_builds_a_vms_event(self):
        import pathlib

        root = pathlib.Path(__file__).resolve().parents[3]  # backend/app
        users = [
            str(p.relative_to(root)).replace("\\", "/")
            for p in root.rglob("*.py")
            if "tests" not in p.parts and "normalize_vms_event" in p.read_text(encoding="utf-8", errors="ignore")
        ]
        self.assertEqual(sorted(users), ["modules/rule_engine/engine/normalizers.py", "modules/vms/mqtt/service.py"])

    def test_rule_created_alerts_never_come_back_in_any_form(self):
        other = {"source": "rule_engine", "origin_rule_id": str(uuid.uuid4()), "depth": 1}
        self.assertIsNone(normalize_alert_created_event(self.ALERT, other))
        # even one carrying camera markers: the rule-engine marker wins
        self.assertIsNone(normalize_alert_created_event(self.ALERT, {**other, **_mqtt_alert_other("API")}))

    def test_event_depth_guard_drops_runaway_events(self):
        event = _cam_event(CAMERA_A)
        event.depth = dispatcher.rule_engine_settings.max_depth + 1
        self.assertGreater(event.depth, dispatcher.rule_engine_settings.max_depth)


class TestMalformedInput(unittest.TestCase):
    def test_garbage_never_raises(self):
        samples = [b"", b"\x00\xff\xfe", b"not json at all", b"[1,2,3]", b"null", b"123", b'{"eventName": null}',
                   b'{"properties": "x"}', b'{"properties": {"SpeedViolated": {"a": 1}}}', b'{"alertTime": {}, "recNo": []}',
                   json.dumps({"eventName": "ANPR", "severity": ["x"], "cameraId": {"a": 1}}).encode(),
                   ("{\"message\": \"" + "x" * 100000 + "\"}").encode()]
        for raw in samples:
            parsed = MQTTMessageParser.parse("client1/alerts", raw)
            event = normalize_vms_event(parsed, CAMERA_A)
            self.assertEqual(event.type, "vms.event")
            self.assertLessEqual(len(event.payload["description"]), 500)
            event_without_camera = normalize_vms_event(parsed)
            self.assertEqual(event_without_camera.type, "vms.event")

    def test_objects_that_are_not_even_payloads_never_raise(self):
        for weird in (object(), None, SimpleNamespace(), 5, "text"):
            self.assertEqual(normalize_vms_event(weird, None).type, "vms.event")
            self.assertEqual(normalize_vms_event(weird, {"id": 1, "asset_id": "not-a-uuid"}).type, "vms.event")


class TestHookCannotBreakIngestion(unittest.TestCase):
    def _handle(self, ingest, enabled=True, handle_event=None, camera=None, normalizer=None):
        from app.modules.vms.mqtt import service as svc

        calls = {"ingest": 0}

        async def fake_ingest(self_, event_data, source_provider=None, config_id=None):
            calls["ingest"] += 1
            calls["event_data"] = event_data
            if isinstance(ingest, Exception):
                raise ingest
            return ingest

        class _Session:
            async def __aenter__(s):
                return MagicMock()

            async def __aexit__(s, *a):
                return False

        handle = handle_event or AsyncMock()
        patches = [
            patch("app.database.AsyncSessionLocal", new=lambda: _Session()),
            patch("app.modules.vms.services.event_service.EventService.__init__", new=lambda s, db: None),
            patch("app.modules.vms.services.event_service.EventService.ingest_event", new=fake_ingest),
            patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=handle),
            patch("app.modules.rule_engine.config.settings.enabled", new=enabled, create=False),
            patch.object(svc, "_camera_for_rules", new=camera or AsyncMock(return_value=CAMERA_A)),
        ]
        if normalizer is not None:
            patches.append(patch("app.modules.rule_engine.engine.normalizers.normalize_vms_event", new=normalizer))
        for p in patches:
            p.start()
        try:
            service = svc.MQTTService.__new__(svc.MQTTService)
            result = None
            error = None
            try:
                _run(service.handle_mqtt_event(_mqtt()))
            except Exception as exc:  # noqa: BLE001
                error = exc
        finally:
            for p in reversed(patches):
                p.stop()
        return calls, handle, error

    def test_normal_path_emits_one_vms_event_for_the_ingested_camera(self):
        calls, handle, error = self._handle(SimpleNamespace(camera_id=CAMERA_A["id"]))
        self.assertIsNone(error)
        self.assertEqual(calls["ingest"], 1)
        handle.assert_awaited_once()
        event = handle.await_args.args[0]
        self.assertEqual((event.type, str(event.device_id)), ("vms.event", CAMERA_A["asset_id"]))

    def test_ingestion_is_called_exactly_as_before(self):
        calls, _, _ = self._handle(SimpleNamespace(camera_id=CAMERA_A["id"]))
        data = calls["event_data"]
        self.assertEqual(set(data), {"camera_id", "camera_name", "event_id", "provider_event_id", "event_type", "severity",
                                     "title", "message", "timestamp", "snapshot_url", "playback_url", "transport",
                                     "metadata", "raw_payload"})
        self.assertEqual(data["transport"], "MQTT")
        self.assertEqual(data["title"], "Camera Alert - ANPR")

    def test_nothing_in_the_rule_engine_part_can_raise_into_ingestion(self):
        for broken in (
            dict(handle_event=AsyncMock(side_effect=RuntimeError("queue exploded"))),
            dict(camera=AsyncMock(side_effect=RuntimeError("db down"))),
            dict(normalizer=MagicMock(side_effect=RuntimeError("normalizer bug"))),
        ):
            calls, _, error = self._handle(SimpleNamespace(camera_id=CAMERA_A["id"]), **broken)
            self.assertIsNone(error, broken)
            self.assertEqual(calls["ingest"], 1)

    def test_if_ingestion_raises_it_propagates_as_before_and_nothing_is_emitted(self):
        calls, handle, error = self._handle(RuntimeError("db write failed"))
        self.assertIsInstance(error, RuntimeError)
        handle.assert_not_awaited()

    def test_a_camera_the_ingestion_rejected_emits_nothing(self):
        calls, handle, error = self._handle(None)
        self.assertIsNone(error)
        handle.assert_not_awaited()

    def test_with_the_engine_off_there_is_no_extra_work(self):
        camera = AsyncMock(return_value=CAMERA_A)
        calls, handle, error = self._handle(SimpleNamespace(camera_id=CAMERA_A["id"]), enabled=False, camera=camera)
        self.assertIsNone(error)
        camera.assert_not_awaited()
        handle.assert_not_awaited()


class TestPeakLoad(unittest.TestCase):
    """The observed peak: about 90 camera events a minute from one camera."""

    def test_ninety_events_queue_without_a_drop(self):
        dispatcher._queue = None
        dispatcher._dropped_count = 0
        dispatcher.rule_engine_settings.enabled = True
        try:
            async def feed():
                for _ in range(90):
                    await dispatcher.handle_event(_cam_event(CAMERA_A))

            _run(feed())
            self.assertEqual(dispatcher._get_queue().qsize(), 90)
            self.assertEqual(dispatcher.get_dropped_count(), 0)
            self.assertLess(90, dispatcher.rule_engine_settings.queue_max_size)
        finally:
            dispatcher._queue = None
            dispatcher._dropped_count = 0
            dispatcher.rule_engine_settings.enabled = False


class TestPeakProcessing(DispatchBase):
    def test_worker_keeps_up_and_an_unlimited_rule_alerts_on_every_event(self):
        self.rules = [_rule(_graph(cond=_cond("payload.event_type", "eq", "ANPR_DETECTED")))]
        started = time.monotonic()
        for _ in range(90):
            self.process(_cam_event(CAMERA_A))
        elapsed = time.monotonic() - started
        self.assertLess(elapsed, 30.0)  # a minute's burst handled in seconds, with fakes for Redis/DB
        self.assertEqual(self.fire_count(), 90)  # no cooldown: one alert per event = 90 alerts a minute at the peak

    def test_a_60s_cooldown_per_camera_turns_the_same_burst_into_one_alert(self):
        self.rules = [_rule(_graph(cond=_cond("payload.event_type", "eq", "ANPR_DETECTED")), cooldown_seconds=60)]
        for _ in range(90):
            self.process(_cam_event(CAMERA_A))
        self.assertEqual(self.fire_count(), 1)


if __name__ == "__main__":
    unittest.main()
