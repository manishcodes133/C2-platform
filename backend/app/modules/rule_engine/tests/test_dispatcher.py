import asyncio
import unittest
import uuid
from unittest.mock import AsyncMock, patch

# See test_walker.py — instantiating any mapped class triggers SQLAlchemy to
# configure every mapper on the shared registry, including cross-module
# string relationships (e.g. app.models.VMSCamera -> "VMSCameraEvent").
import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine import dispatcher
from app.modules.rule_engine.engine.events import Event


def _run(coro):
    return asyncio.run(coro)


def _reset_dispatcher_state():
    dispatcher._queue = None
    dispatcher._dropped_count = 0


class TestKillSwitch(unittest.TestCase):
    def setUp(self):
        _reset_dispatcher_state()

    def tearDown(self):
        _reset_dispatcher_state()
        dispatcher.rule_engine_settings.enabled = False

    def test_handle_event_is_noop_when_disabled(self):
        dispatcher.rule_engine_settings.enabled = False
        event = Event(type="access.denied", source="test")
        _run(dispatcher.handle_event(event))
        # No queue should even have been created — a true no-op.
        self.assertIsNone(dispatcher._queue)

    def test_handle_event_enqueues_when_enabled(self):
        dispatcher.rule_engine_settings.enabled = True
        event = Event(type="access.denied", source="test")
        _run(dispatcher.handle_event(event))
        self.assertEqual(dispatcher._get_queue().qsize(), 1)


class TestQueueOverflow(unittest.TestCase):
    def setUp(self):
        _reset_dispatcher_state()
        dispatcher.rule_engine_settings.enabled = True
        dispatcher.rule_engine_settings.queue_max_size = 2

    def tearDown(self):
        _reset_dispatcher_state()
        dispatcher.rule_engine_settings.enabled = False
        dispatcher.rule_engine_settings.queue_max_size = 1000

    def test_overflow_drops_new_event_and_counts_it(self):
        async def _fill():
            for i in range(4):
                await dispatcher.handle_event(Event(id=str(i), type="access.denied", source="test"))

        _run(_fill())
        # Queue never exceeds its bound...
        self.assertEqual(dispatcher._get_queue().qsize(), 2)
        # ...and the two events that couldn't fit were counted, not silently lost.
        self.assertEqual(dispatcher.get_dropped_count(), 2)

    def test_handle_event_never_raises_on_overflow(self):
        async def _fill():
            for i in range(10):
                await dispatcher.handle_event(Event(id=str(i), type="access.denied", source="test"))

        try:
            _run(_fill())
        except Exception as exc:  # pragma: no cover
            self.fail(f"handle_event raised on overflow: {exc}")


class TestLoopProtection(unittest.TestCase):
    def test_event_beyond_max_depth_is_dropped_before_rule_lookup(self):
        dispatcher.rule_engine_settings.max_depth = 1
        event = Event(type="access.denied", source="test", depth=5)

        with patch("app.modules.rule_engine.engine.dispatcher.is_duplicate_event", new=AsyncMock(return_value=False)), \
             patch("app.modules.rule_engine.engine.dispatcher.get_enabled_rules_for_event", new=AsyncMock()) as mock_get_rules:
            _run(dispatcher._process_event(event))
            mock_get_rules.assert_not_called()

    def test_event_within_max_depth_proceeds_to_rule_lookup(self):
        dispatcher.rule_engine_settings.max_depth = 1
        event = Event(type="access.denied", source="test", depth=1)

        with patch("app.modules.rule_engine.engine.dispatcher.is_duplicate_event", new=AsyncMock(return_value=False)), \
             patch("app.modules.rule_engine.engine.dispatcher.get_enabled_rules_for_event", new=AsyncMock(return_value=[])) as mock_get_rules:
            _run(dispatcher._process_event(event))
            mock_get_rules.assert_called_once()


class TestDuplicateEventDedup(unittest.TestCase):
    def test_duplicate_event_skips_rule_lookup(self):
        event = Event(type="access.denied", source="test")

        with patch("app.modules.rule_engine.engine.dispatcher.is_duplicate_event", new=AsyncMock(return_value=True)), \
             patch("app.modules.rule_engine.engine.dispatcher.get_enabled_rules_for_event", new=AsyncMock()) as mock_get_rules:
            _run(dispatcher._process_event(event))
            mock_get_rules.assert_not_called()


class FakeRuleRunResult:
    def __init__(self, matched, error, rule_id=None, rule_version=1):
        rule_id = rule_id or str(uuid.uuid4())
        self.matched = matched
        self.error = error
        self.rule_id = rule_id
        self.rule_version = rule_version
        self.path_taken = []
        self.actions_run = []
        self.duration_ms = 5


class TestLogPersistenceSampling(unittest.TestCase):
    def setUp(self):
        dispatcher.rule_engine_settings.log_sample_rate = 0.0

    def tearDown(self):
        dispatcher.rule_engine_settings.log_sample_rate = 0.0

    def test_match_is_always_logged(self):
        db = _FakeDb()
        event = Event(type="access.denied", source="test")
        result = FakeRuleRunResult(matched=True, error=None)
        _run(dispatcher._persist_log(db, event, result))
        self.assertEqual(len(db.added), 1)

    def test_error_is_always_logged(self):
        db = _FakeDb()
        event = Event(type="access.denied", source="test")
        result = FakeRuleRunResult(matched=False, error="boom")
        _run(dispatcher._persist_log(db, event, result))
        self.assertEqual(len(db.added), 1)

    def test_non_match_not_logged_at_zero_sample_rate(self):
        dispatcher.rule_engine_settings.log_sample_rate = 0.0
        db = _FakeDb()
        event = Event(type="access.denied", source="test")
        result = FakeRuleRunResult(matched=False, error=None)
        _run(dispatcher._persist_log(db, event, result))
        self.assertEqual(len(db.added), 0)

    def test_non_match_always_logged_at_full_sample_rate(self):
        dispatcher.rule_engine_settings.log_sample_rate = 1.0
        db = _FakeDb()
        event = Event(type="access.denied", source="test")
        result = FakeRuleRunResult(matched=False, error=None)
        _run(dispatcher._persist_log(db, event, result))
        self.assertEqual(len(db.added), 1)


class _FakeDb:
    def __init__(self):
        self.added = []

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        return None

    async def rollback(self):
        return None


if __name__ == "__main__":
    unittest.main()
