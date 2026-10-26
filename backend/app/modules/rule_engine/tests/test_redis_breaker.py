"""Shared Redis circuit breaker (engine.redis_client) and the fallbacks it feeds."""

import asyncio
import time
import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine import cooldown, counters, redis_client
from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.tests.test_counters import FakeRedis


def _run(coro):
    return asyncio.run(coro)


class _GoodClient(FakeRedis):
    async def ping(self):
        return True


class _DownClient:
    async def ping(self):
        raise ConnectionError("connection refused")


class _HangingClient:
    async def ping(self):
        await asyncio.sleep(10)


class BreakerBase(unittest.TestCase):
    def setUp(self):
        redis_client.reset_breaker()
        counters.reset_state()
        cooldown._memory_cooldowns.clear()
        cooldown._memory_dedup.clear()
        self.addCleanup(redis_client.reset_breaker)
        self.addCleanup(counters.reset_state)

    def from_url(self, *clients):
        """Patch redis.asyncio.from_url to hand out the given clients in order
        (the last one repeats)."""
        seq = list(clients)
        mock = MagicMock(side_effect=lambda *a, **k: seq.pop(0) if len(seq) > 1 else seq[0])
        patcher = patch("redis.asyncio.from_url", new=mock)
        patcher.start()
        self.addCleanup(patcher.stop)
        return mock


class TestBreaker(BreakerBase):
    def test_failure_opens_breaker_and_no_repeated_attempts(self):
        from_url = self.from_url(_DownClient())
        for _ in range(25):
            self.assertIsNone(_run(redis_client.get_redis()))
        self.assertEqual(from_url.call_count, 1)  # one attempt, then skipped during backoff

    def test_outage_wait_is_bounded_and_paid_once(self):
        self.from_url(_HangingClient())
        t0 = time.monotonic()
        self.assertIsNone(_run(redis_client.get_redis()))
        first = time.monotonic() - t0
        self.assertLess(first, 1.0)  # a hung Redis costs well under a second, not seconds
        t1 = time.monotonic()
        for _ in range(50):
            _run(redis_client.get_redis())
        self.assertLess(time.monotonic() - t1, 0.5)  # 50 more calls: no waiting at all

    def test_command_failure_opens_breaker_without_a_new_connection_attempt(self):
        good = _GoodClient()
        from_url = self.from_url(good)
        self.assertIs(_run(redis_client.get_redis()), good)
        redis_client.reset_client()  # what a caller does after a command raised
        self.assertIsNone(_run(redis_client.get_redis()))
        self.assertEqual(from_url.call_count, 1)

    def test_retries_once_after_backoff_and_recovers(self):
        from_url = self.from_url(_DownClient(), _GoodClient())
        self.assertIsNone(_run(redis_client.get_redis()))
        self.assertIsNone(_run(redis_client.get_redis()))
        self.assertEqual(from_url.call_count, 1)
        redis_client._open_until = 0.0  # backoff elapsed
        self.assertIsNotNone(_run(redis_client.get_redis()))
        self.assertEqual(from_url.call_count, 2)
        self.assertIsNotNone(_run(redis_client.get_redis()))  # closed again: cached client
        self.assertEqual(from_url.call_count, 2)

    def test_failed_retry_reopens_the_breaker(self):
        from_url = self.from_url(_DownClient())
        _run(redis_client.get_redis())
        redis_client._open_until = 0.0
        self.assertIsNone(_run(redis_client.get_redis()))
        self.assertEqual(from_url.call_count, 2)
        for _ in range(10):
            _run(redis_client.get_redis())
        self.assertEqual(from_url.call_count, 2)

    def test_degradation_and_recovery_each_logged_once(self):
        self.from_url(_DownClient(), _DownClient(), _GoodClient())
        with self.assertLogs(redis_client.logger, level="INFO") as logs:
            for _ in range(3):
                _run(redis_client.get_redis())
                redis_client._open_until = 0.0
            self.assertIsNotNone(_run(redis_client.get_redis()))
            _run(redis_client.get_redis())
        unavailable = [m for m in logs.output if "unavailable" in m]
        reconnected = [m for m in logs.output if "reconnected" in m]
        self.assertEqual(len(unavailable), 1)
        self.assertEqual(len(reconnected), 1)


class TestFallbacksDuringBackoff(BreakerBase):
    def _event(self, eid=None):
        return Event(id=eid or str(uuid.uuid4()), type="access.denied", device_id=uuid.uuid4(),
                     timestamp=datetime.now(timezone.utc))

    def test_cooldown_dedup_and_counters_use_memory_with_no_redis_waits(self):
        from_url = self.from_url(_HangingClient())
        _run(redis_client.get_redis())  # trips the breaker (single bounded wait)
        calls_after_trip = from_url.call_count

        t0 = time.monotonic()
        self.assertTrue(_run(cooldown.check_and_set_cooldown("r:d", 60)))
        self.assertFalse(_run(cooldown.check_and_set_cooldown("r:d", 60)))  # real throttle in memory
        self.assertFalse(_run(cooldown.is_duplicate_event("evt-1")))
        self.assertTrue(_run(cooldown.is_duplicate_event("evt-1")))
        e = self._event()
        _run(counters.record_event(e, {"device": 300, "global": 300}))
        out = _run(counters.get_counts(e, {("access.denied", "device", "5m"), ("access.denied", "global", "5m")}))
        _run(counters.set_latch("r:d"))
        self.assertTrue(_run(counters.is_latched("r:d")))
        self.assertLess(time.monotonic() - t0, 0.5)

        self.assertEqual(sorted(out.values()), [1, 1])
        self.assertEqual(from_url.call_count, calls_after_trip)  # nobody retried Redis

    def test_counting_returns_to_redis_after_recovery(self):
        good = _GoodClient()
        self.from_url(_DownClient(), good)
        e = self._event()
        _run(counters.record_event(e, {"device": 300}))  # outage: memory
        redis_client._open_until = 0.0
        _run(counters.record_event(self._event(), {"device": 300}))  # Redis again
        self.assertTrue(any(k.startswith("rule_engine:counter:") for k in good.z))
        self.assertEqual(len(counters._memory_counters), 1)  # outage counts stay in memory, not merged


class TestOutageLogging(BreakerBase):
    def test_a_whole_outage_logs_one_warning_across_every_fallback(self):
        import logging

        from app.modules.rule_engine.engine import cache

        self.from_url(_DownClient())
        with self.assertLogs("app.modules.rule_engine", level="WARNING") as logs:
            e = Event(id="evt-x", type="access.denied", device_id=uuid.uuid4(), timestamp=datetime.now(timezone.utc))
            for _ in range(20):
                _run(redis_client.get_redis())
                _run(cooldown.check_and_set_cooldown("r:d", 60))
                _run(cooldown.is_duplicate_event("evt-x"))
                _run(counters.record_event(e, {"device": 300}))
                _run(counters.get_counts(e, {("access.denied", "device", "5m")}))
                _run(counters.set_latch("r:d"))
                _run(cache.invalidate_cache())
            # Also a command failing on a connected client (reset_client) is the same outage.
            redis_client.reset_client()
            logging.getLogger("app.modules.rule_engine.engine.cooldown").debug("noise")  # debug is not captured
        warnings = [m for m in logs.output if "WARNING" in m]
        self.assertEqual(len(warnings), 1, warnings)
        self.assertIn("rule_engine.redis.unavailable", warnings[0])


if __name__ == "__main__":
    unittest.main()
