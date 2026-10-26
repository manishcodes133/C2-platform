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

from app.modules.rule_engine.engine import cache
from app.modules.rule_engine.models.rule import Rule


def _run(coro):
    return asyncio.run(coro)


def _reset_cache_state():
    cache._cache_by_event = {}
    cache._cache_initialized = False
    cache._cached_version = None
    cache._cache_loaded_monotonic = 0.0


def _rule(trigger_event="access.denied"):
    return Rule(
        id=uuid.uuid4(), name="R", trigger_event=trigger_event, graph={"nodes": [], "edges": []},
        priority=100, cooldown_seconds=0, version=1, enabled=True,
    )


class FakeScalars:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def scalars(self):
        return FakeScalars(self._rows)


class FakeDb:
    def __init__(self, rows):
        self.rows = rows
        self.execute_count = 0

    async def execute(self, stmt):
        self.execute_count += 1
        return FakeResult(self.rows)


class FakeRedis:
    def __init__(self):
        self.store: dict[str, str] = {}

    async def get(self, key):
        return self.store.get(key)

    async def incr(self, key):
        val = int(self.store.get(key, 0)) + 1
        self.store[key] = str(val)
        return val


class TestCacheInitialLoad(unittest.TestCase):
    def setUp(self):
        _reset_cache_state()

    def test_first_call_loads_from_db_even_with_redis_down(self):
        db = FakeDb([_rule("access.denied")])
        with patch("app.modules.rule_engine.engine.cache.get_redis", new=AsyncMock(return_value=None)):
            rules = _run(cache.get_enabled_rules_for_event(db, "access.denied"))
        self.assertEqual(len(rules), 1)
        self.assertEqual(db.execute_count, 1)

    def test_second_call_uses_cache_not_db_when_redis_down_within_ttl(self):
        db = FakeDb([_rule("access.denied")])
        with patch("app.modules.rule_engine.engine.cache.get_redis", new=AsyncMock(return_value=None)):
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
        self.assertEqual(db.execute_count, 1)


class TestCacheInvalidation(unittest.TestCase):
    def setUp(self):
        _reset_cache_state()

    def test_version_bump_forces_reload_across_calls(self):
        """Simulates cross-worker invalidation: worker A's invalidate_cache()
        bumps the shared Redis version; worker B (this process) must notice
        on its next read and reload, even though nothing local changed.
        """
        redis = FakeRedis()
        db = FakeDb([_rule("access.denied")])

        with patch("app.modules.rule_engine.engine.cache.get_redis", new=AsyncMock(return_value=redis)):
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
            self.assertEqual(db.execute_count, 1)

            # No change yet — same version, should NOT reload.
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
            self.assertEqual(db.execute_count, 1)

            # Someone (another worker, or this one via RuleService) invalidates.
            _run(cache.invalidate_cache())

            db.rows = [_rule("access.denied"), _rule("access.denied")]
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
            self.assertEqual(db.execute_count, 2)

    def test_unrelated_trigger_event_returns_empty_without_reload_storm(self):
        redis = FakeRedis()
        db = FakeDb([_rule("access.denied")])
        with patch("app.modules.rule_engine.engine.cache.get_redis", new=AsyncMock(return_value=redis)):
            _run(cache.get_enabled_rules_for_event(db, "access.denied"))
            rules = _run(cache.get_enabled_rules_for_event(db, "device.offline"))
            self.assertEqual(rules, [])
            # Second lookup of a *different*, rule-less event type must not
            # have triggered a second DB reload.
            self.assertEqual(db.execute_count, 1)


if __name__ == "__main__":
    unittest.main()
