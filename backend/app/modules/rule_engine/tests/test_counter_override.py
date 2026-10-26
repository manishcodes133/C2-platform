"""Test-tab counter values: used by dry runs only, never by live evaluation,
validated at the API boundary, with plain-words reasons when context is missing."""
import asyncio
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from pydantic import ValidationError

from app.modules.rule_engine.engine import counters
from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.engine.walker import evaluate_rule
from app.modules.rule_engine.schemas.test import RuleTestRequest

POS = {"x": 0, "y": 0}
GRAPH = {
    "nodes": [
        {"id": "t1", "type": "trigger", "position": POS, "data": {"event": "access.denied"}},
        {"id": "c1", "type": "condition", "position": POS,
         "data": {"field": "stats.access_denied_device_5m", "op": "gte", "value": {"mode": "literal", "value": 3}}},
        {"id": "a1", "type": "action", "position": POS, "data": {"type": "notify", "message": "burst"}},
    ],
    "edges": [
        {"id": "e1", "source": "t1", "target": "c1"},
        {"id": "e2", "source": "c1", "target": "a1", "sourceHandle": "true"},
    ],
}
DEVICE = uuid.uuid4()


def _run(coro):
    return asyncio.run(coro)


def _rule():
    return SimpleNamespace(id=uuid.uuid4(), version=1, graph=GRAPH)


class TestCounterOverride(unittest.TestCase):
    def setUp(self):
        counters.reset_state()
        p = patch.object(counters, "get_redis", new=AsyncMock(return_value=None))
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(counters.reset_state)

    def _dry(self, overrides, device=DEVICE):
        event = Event(type="access.denied", device_id=device)
        return _run(evaluate_rule(None, _rule(), event, dry_run=True, counter_overrides=overrides))

    def test_override_is_used_in_a_dry_run(self):
        result = self._dry({"stats.access_denied_device_5m": 3})
        self.assertTrue(result.matched)
        self.assertIn("stats.access_denied_device_5m (3) gte 3 -> True", result.node_results[1].reason)

    def test_override_below_threshold_does_not_match(self):
        self.assertFalse(self._dry({"stats.access_denied_device_5m": 2}).matched)

    def test_override_works_even_when_the_event_has_no_device_id(self):
        self.assertTrue(self._dry({"stats.access_denied_device_5m": 5}, device=None).matched)

    def test_name_without_stats_prefix_is_accepted(self):
        self.assertTrue(self._dry({"access_denied_device_5m": 4}).matched)

    def test_override_overrides_a_real_recorded_count(self):
        for i in range(5):
            _run(counters.record_event(Event(id=f"e{i}", type="access.denied", device_id=DEVICE), {"device": 300}))
        self.assertTrue(self._dry(None).matched)  # 5 real events
        self.assertFalse(self._dry({"stats.access_denied_device_5m": 1}).matched)

    def test_override_is_ignored_by_a_live_evaluation(self):
        executed = AsyncMock(return_value={"ok": True})
        event = Event(type="access.denied", device_id=DEVICE)
        with patch("app.modules.rule_engine.engine.walker.run_action", new=executed):
            result = _run(evaluate_rule(None, _rule(), event, dry_run=False,
                                        counter_overrides={"stats.access_denied_device_5m": 99}))
        self.assertFalse(result.matched)  # real count is 0
        executed.assert_not_awaited()

    def test_override_is_never_written_to_the_counters(self):
        self._dry({"stats.access_denied_device_5m": 99})
        count = _run(counters.get_counts(
            Event(type="access.denied", device_id=DEVICE), {("access.denied", "device", "5m")}
        ))
        self.assertEqual(count["access_denied_device_5m"], 0)


class TestRequestValidation(unittest.TestCase):
    def _req(self, counters_):
        return RuleTestRequest.model_validate({"event": {"type": "access.denied"}, "counters": counters_})

    def test_valid_counters_pass(self):
        self.assertEqual(self._req({"stats.access_denied_global_1h": 7}).counters, {"stats.access_denied_global_1h": 7})

    def test_omitting_counters_is_fine(self):
        self.assertIsNone(RuleTestRequest.model_validate({"event": {"type": "x"}}).counters)

    def test_non_counter_names_are_rejected(self):
        for bad in ("payload.reason", "stats.foo", "stats.access_denied_device_7m", "device.name"):
            with self.assertRaises(ValidationError, msg=bad):
                self._req({bad: 1})

    def test_negative_and_non_finite_values_are_rejected(self):
        for bad in (-1, float("inf")):
            with self.assertRaises(ValidationError):
                self._req({"stats.access_denied_device_5m": bad})


class TestPlainWordsReasons(unittest.TestCase):
    def _reason(self, field):
        from app.modules.rule_engine.engine.evaluator import evaluate_condition

        _, err = evaluate_condition({"stats": {}, "device": {}, "payload": {}}, field, "eq",
                                    {"mode": "literal", "value": 1})
        return err

    def test_missing_device_counter_says_how_to_fix(self):
        err = self._reason("stats.access_denied_device_5m")
        self.assertTrue(err.startswith("field 'stats.access_denied_device_5m' not found in context"))
        self.assertIn('add a real "device_id"', err)
        self.assertIn("Counter values", err)

    def test_missing_building_counter_mentions_building_id(self):
        self.assertIn('"building_id"', self._reason("stats.access_denied_building_1h"))

    def test_missing_device_data_says_how_to_fix(self):
        err = self._reason("device.name")
        self.assertIn('add a real "device_id"', err)

    def test_ordinary_payload_key_gets_no_hint(self):
        self.assertEqual(self._reason("payload.nothing"), "field 'payload.nothing' not found in context")


if __name__ == "__main__":
    unittest.main()
