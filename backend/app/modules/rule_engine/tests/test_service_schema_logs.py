import asyncio
import unittest
import uuid
from types import SimpleNamespace

# See test_walker.py — RuleService.get_schema builds SQLAlchemy expressions
# against AccessBuilding/AccessDoor, which can trigger full mapper
# configuration across the shared registry, including cross-module string
# relationships (e.g. app.models.VMSCamera -> "VMSCameraEvent").
import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.service import RuleService


def _run(coro):
    return asyncio.run(coro)


class SeqResult:
    """A single canned SQLAlchemy-result stand-in — duck-types whichever
    accessor the caller uses (.scalar_one() or .scalars().all())."""

    def __init__(self, value):
        self._value = value

    def scalar_one(self):
        return self._value

    def scalars(self):
        return self

    def all(self):
        return self._value


class SeqDb:
    """Returns pre-canned results for successive execute() calls, in the
    exact order the service under test issues them."""

    def __init__(self, results):
        self._results = list(results)

    async def execute(self, stmt):
        return self._results.pop(0)


class TestGetSchemaPickers(unittest.TestCase):
    def test_includes_buildings_devices_and_the_one_real_sop(self):
        building_id = uuid.uuid4()
        device_id = uuid.uuid4()
        db = SeqDb(
            [
                SeqResult([SimpleNamespace(id=building_id, name="HQ")]),
                SeqResult([SimpleNamespace(id=device_id, name="Reception Door")]),
            ]
        )
        service = RuleService(db)
        schema = _run(service.get_schema())

        self.assertEqual(len(schema.buildings), 1)
        self.assertEqual(schema.buildings[0].id, str(building_id))
        self.assertEqual(schema.buildings[0].name, "HQ")

        self.assertEqual(len(schema.devices), 1)
        self.assertEqual(schema.devices[0].name, "Reception Door")

        self.assertEqual(len(schema.sops), 1)
        self.assertEqual(schema.sops[0].code, "SOP_ALERT_RESPONSE")

    def test_existing_fields_unaffected(self):
        db = SeqDb([SeqResult([]), SeqResult([])])
        service = RuleService(db)
        schema = _run(service.get_schema())

        self.assertTrue(len(schema.event_types) > 0)
        self.assertTrue(len(schema.operators) > 0)
        self.assertTrue(any(a.type == "attach_sop" for a in schema.actions))
        self.assertTrue(any(a.type == "create_alert" for a in schema.actions))


class TestListLogsPagination(unittest.TestCase):
    def test_returns_items_and_total(self):
        rule_id = uuid.uuid4()
        rows = [SimpleNamespace(id=uuid.uuid4())]
        db = SeqDb([SeqResult(1), SeqResult(rows)])
        service = RuleService(db)

        result_rows, total = _run(service.list_logs(rule_id, limit=10, offset=0))

        self.assertEqual(total, 1)
        self.assertEqual(result_rows, rows)

    def test_accepts_matched_and_error_and_date_filters_without_raising(self):
        from datetime import datetime, timezone

        rule_id = uuid.uuid4()
        db = SeqDb([SeqResult(0), SeqResult([])])
        service = RuleService(db)

        result_rows, total = _run(
            service.list_logs(
                rule_id,
                limit=50,
                offset=10,
                matched=True,
                has_error=False,
                start=datetime(2026, 1, 1, tzinfo=timezone.utc),
                end=datetime(2026, 12, 31, tzinfo=timezone.utc),
            )
        )
        self.assertEqual(total, 0)
        self.assertEqual(result_rows, [])


if __name__ == "__main__":
    unittest.main()
