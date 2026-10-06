import asyncio
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.modules.rule_engine.actions.create_alert import create_alert
from app.modules.rule_engine.engine import location
from app.modules.rule_engine.engine.context import build_context
from app.modules.rule_engine.engine.events import Event

BUILDING_ID = uuid.uuid4()
FLOOR_ID = uuid.uuid4()
DOOR_ID = uuid.uuid4()
BUILDING = {"id": str(BUILDING_ID), "name": "HQ", "code": "HQ", "latitude": 28.5, "longitude": 77.1}
FLOOR = {"id": str(FLOOR_ID), "name": "Floor 2", "building_id": str(BUILDING_ID)}


def _run(coro):
    return asyncio.run(coro)


class _Patches:
    def __enter__(self):
        location.reset_cache()
        self.door = AsyncMock(return_value=SimpleNamespace(building_id=BUILDING_ID, floor_id=FLOOR_ID))
        self.building = AsyncMock(return_value=BUILDING)
        self.floor = AsyncMock(return_value=FLOOR)
        self.created = AsyncMock(return_value={"id": "alert-1", "status": "NEW"})
        self._ps = [
            patch.object(location, "_fetch_door", self.door),
            patch.object(location, "_resolve_building", self.building),
            patch.object(location, "_resolve_floor", self.floor),
            patch("app.modules.rule_engine.actions.create_alert.create_module_alert", self.created),
            patch("app.modules.rule_engine.actions.create_alert.audit.log_system"),
        ]
        for p in self._ps:
            p.start()
        return self

    def __exit__(self, *exc):
        for p in self._ps:
            p.stop()
        location.reset_cache()


async def _context(event: Event, graph_text_needs=frozenset()):
    # db=None: nothing is looked up by build_context itself, like a rule that
    # never mentions building./device./floor.
    return await build_context(None, event, set(graph_text_needs))


class TestCreateAlertLocation(unittest.TestCase):
    def _fire(self, event: Event, db=object()):
        ctx = _run(_context(event))
        _run(create_alert({"severity": "HIGH", "title": "t"}, ctx, db))

    def test_device_id_resolves_building_coordinates_without_the_rule_mentioning_them(self):
        with _Patches() as p:
            self._fire(Event(type="access.denied", device_id=DOOR_ID))
        kwargs = p.created.call_args.kwargs
        self.assertEqual((kwargs["latitude"], kwargs["longitude"]), (28.5, 77.1))
        self.assertEqual(kwargs["other"]["building_id"], str(BUILDING_ID))
        self.assertEqual(kwargs["other"]["floor_id"], str(FLOOR_ID))

    def test_building_id_alone_is_enough(self):
        with _Patches() as p:
            self._fire(Event(type="alert.created", building_id=BUILDING_ID))
        self.assertEqual(p.created.call_args.kwargs["latitude"], 28.5)
        p.door.assert_not_called()

    def test_floor_id_alone_resolves_floor(self):
        with _Patches() as p:
            self._fire(Event(type="access.denied", floor_id=FLOOR_ID))
        self.assertEqual(p.created.call_args.kwargs["other"]["floor_id"], str(FLOOR_ID))

    def test_event_with_no_location_creates_an_alert_without_coordinates(self):
        with _Patches() as p:
            self._fire(Event(type="alert.created"))
        kwargs = p.created.call_args.kwargs
        self.assertIsNone(kwargs["latitude"])
        self.assertIsNone(kwargs["longitude"])
        self.assertIsNone(kwargs["other"]["building_id"])
        p.door.assert_not_called()
        p.building.assert_not_called()

    def test_lookups_are_cached_across_events(self):
        with _Patches() as p:
            for _ in range(3):
                self._fire(Event(type="access.denied", device_id=DOOR_ID))
        self.assertEqual(p.door.await_count, 1)
        self.assertEqual(p.building.await_count, 1)
        self.assertEqual(p.created.await_count, 3)

    def test_context_already_holding_a_building_is_not_looked_up_again(self):
        with _Patches() as p:
            ctx = _run(_context(Event(type="access.denied", building_id=BUILDING_ID)))
            ctx["building"] = dict(BUILDING)
            ctx["floor"] = dict(FLOOR)
            _run(create_alert({"severity": "HIGH", "title": "t"}, ctx, object()))
        p.building.assert_not_called()
        self.assertEqual(p.created.call_args.kwargs["latitude"], 28.5)

    def test_lookup_failure_degrades_to_no_location(self):
        with _Patches() as p:
            p.building.side_effect = RuntimeError("db down")
            self._fire(Event(type="access.denied", building_id=BUILDING_ID))
        self.assertIsNone(p.created.call_args.kwargs["latitude"])

    def test_location_ids_are_not_reachable_from_rule_text(self):
        from app.modules.rule_engine.engine.fields import is_field_path_allowed

        self.assertFalse(is_field_path_allowed("_location.device_id"))


if __name__ == "__main__":
    unittest.main()
