"""Building-scoped counters for real access events: the sync path already holds
each door's building/floor (the door index it loaded), so the normalized event
carries them with no extra query."""

import asyncio
import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.access_control.models.door import AccessDoor
from app.modules.access_control.models.event import AccessEvent, RESULT_DENIED, SOURCE_FACECHK
from app.modules.access_control.services.sync_service import SyncService
from app.modules.rule_engine.engine import counters
from app.modules.rule_engine.engine.normalizers import normalize_access_event, normalize_device_offline_event
from app.modules.rule_engine.tests.test_counters import FakeRedis

BUILDING_1, BUILDING_2 = uuid.uuid4(), uuid.uuid4()
FLOOR_1 = uuid.uuid4()


def _run(coro):
    return asyncio.run(coro)


def _door(building_id, floor_id=None, name="Door"):
    return AccessDoor(id=uuid.uuid4(), code=f"c-{uuid.uuid4().hex[:6]}", name=name,
                      building_id=building_id, floor_id=floor_id)


def _denied(door):
    return AccessEvent(id=uuid.uuid4(), source=SOURCE_FACECHK, result=RESULT_DENIED,
                       occurred_at=datetime.now(timezone.utc), door_id=door.id if door else None)


def _push(events, doors):
    captured = []

    async def fake_handle(ev):
        captured.append(ev)

    with patch("app.modules.access_control.services.alert_bridge.push_access_event_alert",
               new=AsyncMock(return_value=None)), \
         patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=fake_handle):
        _run(SyncService(session=None)._push_alerts(events, doors))
    return captured


class TestNormalizedEventsCarryBuilding(unittest.TestCase):
    def test_push_alerts_sets_building_and_floor_from_the_loaded_door_index(self):
        d1, d2, orphan_event = _door(BUILDING_1, FLOOR_1, "A"), _door(BUILDING_2, None, "B"), _denied(None)
        door_index = {"A": d1, "a": d1, "B": d2, "b": d2}  # the real index holds several keys per door
        events = _push([_denied(d1), _denied(d2), orphan_event], door_index)
        by_dev = {e.device_id: e for e in events if e.device_id}
        self.assertEqual(by_dev[d1.id].building_id, BUILDING_1)
        self.assertEqual(by_dev[d1.id].floor_id, FLOOR_1)
        self.assertEqual(by_dev[d2.id].building_id, BUILDING_2)
        self.assertIsNone(by_dev[d2.id].floor_id)
        unmatched = [e for e in events if e.device_id is None][0]
        self.assertIsNone(unmatched.building_id)  # unmatched door: no building, no error

    def test_without_a_door_index_behaviour_is_unchanged(self):
        d1 = _door(BUILDING_1)
        (ev,) = _push([_denied(d1)], None)
        self.assertEqual(ev.device_id, d1.id)
        self.assertIsNone(ev.building_id)

    def test_normalize_access_event_defaults_have_no_building(self):
        ev = normalize_access_event(_denied(_door(BUILDING_1)))
        self.assertIsNone(ev.building_id)
        self.assertIsNone(ev.floor_id)

    def test_device_offline_event_carries_the_doors_building(self):
        door = _door(BUILDING_1, FLOOR_1)
        door.last_seen_at = None
        ev = normalize_device_offline_event(door)
        self.assertEqual((ev.building_id, ev.floor_id), (BUILDING_1, FLOOR_1))


class TestBuildingCounterWithRealisticEvents(unittest.TestCase):
    def setUp(self):
        counters.reset_state()
        self.redis = FakeRedis()
        p = patch.object(counters, "get_redis", new=AsyncMock(return_value=self.redis))
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(counters.reset_state)

    def test_two_doors_in_one_building_share_a_building_count(self):
        d1, d2, d3 = _door(BUILDING_1), _door(BUILDING_1), _door(BUILDING_2)
        idx = {"1": d1, "2": d2, "3": d3}
        events = _push([_denied(d1), _denied(d2), _denied(d1), _denied(d3)], idx)
        for ev in events:
            _run(counters.record_event(ev, {"building": 300, "device": 300}))
        ref = {("access.denied", "building", "5m"), ("access.denied", "device", "5m")}
        b1 = _run(counters.get_counts(events[0], ref))
        self.assertEqual(b1["access_denied_building_5m"], 3)  # d1, d2, d1
        self.assertEqual(b1["access_denied_device_5m"], 2)
        b2 = _run(counters.get_counts(events[3], ref))
        self.assertEqual(b2["access_denied_building_5m"], 1)

    def test_door_without_a_building_skips_the_building_counter_only(self):
        d = _door(None)
        (ev,) = _push([_denied(d)], {"x": d})
        _run(counters.record_event(ev, {"building": 300, "device": 300}))
        out = _run(counters.get_counts(ev, {("access.denied", "building", "5m"), ("access.denied", "device", "5m")}))
        self.assertNotIn("access_denied_building_5m", out)
        self.assertEqual(out["access_denied_device_5m"], 1)


if __name__ == "__main__":
    unittest.main()
