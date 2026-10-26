import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from app.modules.rule_engine.engine import cooldown


def _run(coro):
    return asyncio.run(coro)


class FakeRedis:
    """Minimal Redis stand-in: SET NX EX semantics only."""

    def __init__(self):
        self.store: dict[str, str] = {}

    async def set(self, key, value, nx=False, ex=None):
        if nx and key in self.store:
            return None
        self.store[key] = value
        return True


def _reset_memory_state():
    cooldown._memory_cooldowns.clear()
    cooldown._memory_dedup.clear()
    cooldown._redis_degraded_logged = False


class TestCooldownRedisPath(unittest.TestCase):
    def setUp(self):
        _reset_memory_state()

    def test_same_key_twice_only_first_proceeds(self):
        fake = FakeRedis()
        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=fake)):
            first = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
            second = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
        self.assertTrue(first)
        self.assertFalse(second)

    def test_different_keys_both_proceed(self):
        fake = FakeRedis()
        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=fake)):
            a = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
            b = _run(cooldown.check_and_set_cooldown("rule1:door2", 60))
        self.assertTrue(a)
        self.assertTrue(b)


class TestDedupRedisPath(unittest.TestCase):
    def setUp(self):
        _reset_memory_state()

    def test_same_event_id_twice_is_flagged_duplicate_on_second(self):
        fake = FakeRedis()
        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=fake)):
            first = _run(cooldown.is_duplicate_event("evt-1"))
            second = _run(cooldown.is_duplicate_event("evt-1"))
        self.assertFalse(first)   # first sighting: not a duplicate
        self.assertTrue(second)   # second sighting: duplicate


class TestRedisDownFallback(unittest.TestCase):
    """Redis unavailable must degrade to a real in-memory throttle, not a bypass."""

    def setUp(self):
        _reset_memory_state()

    def test_cooldown_falls_back_to_memory_when_redis_down(self):
        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=None)):
            first = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
            second = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
        self.assertTrue(first)
        self.assertFalse(second)  # still throttled — no alert storm despite Redis being down

    def test_dedup_falls_back_to_memory_when_redis_down(self):
        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=None)):
            first = _run(cooldown.is_duplicate_event("evt-1"))
            second = _run(cooldown.is_duplicate_event("evt-1"))
        self.assertFalse(first)
        self.assertTrue(second)

    def test_redis_command_exception_also_falls_back(self):
        class ExplodingRedis:
            async def set(self, *a, **k):
                raise ConnectionError("redis timeout")

        with patch("app.modules.rule_engine.engine.cooldown.get_redis", new=AsyncMock(return_value=ExplodingRedis())), \
             patch("app.modules.rule_engine.engine.cooldown.reset_client"):
            first = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
            second = _run(cooldown.check_and_set_cooldown("rule1:door1", 60))
        self.assertTrue(first)
        self.assertFalse(second)


if __name__ == "__main__":
    unittest.main()
