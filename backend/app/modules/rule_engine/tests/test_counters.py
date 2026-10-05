import asyncio
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine import counters
from app.modules.rule_engine.engine.cache import _build_counter_needs
from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.engine.fields import (
    counter_field_name,
    fields_for_event,
    parse_counter_refs,
)
from app.modules.rule_engine.models.rule import Rule

DOOR_A = uuid.uuid4()
DOOR_B = uuid.uuid4()
BUILDING = uuid.uuid4()
POS = {"x": 0, "y": 0}


def _run(coro):
    return asyncio.run(coro)


class FakeRedis:
    """Sorted-set / string subset of Redis used by counters + cooldown."""

    def __init__(self):
        self.z: dict[str, dict[str, float]] = {}
        self.kv: dict[str, str] = {}
        self.fail = False

    def _check(self):
        if self.fail:
            raise ConnectionError("redis down")

    def pipeline(self, transaction=True):
        return FakePipeline(self)

    async def zcount(self, key, lo, hi):
        self._check()
        return sum(1 for s in self.z.get(key, {}).values() if s >= lo)

    async def exists(self, key):
        self._check()
        return int(key in self.kv)

    async def set(self, key, value, nx=False, ex=None):
        self._check()
        if nx and key in self.kv:
            return None
        self.kv[key] = value
        return True

    async def delete(self, key):
        self._check()
        self.kv.pop(key, None)


class FakePipeline:
    def __init__(self, redis):
        self.redis = redis
        self.ops = []

    def zadd(self, key, mapping, nx=False):
        self.ops.append(("zadd", key, mapping, nx))

    def zremrangebyscore(self, key, lo, hi):
        self.ops.append(("zrs", key, lo, hi))

    def zremrangebyrank(self, key, start, stop):
        self.ops.append(("zrr", key, start, stop))

    def expire(self, key, ttl):
        self.ops.append(("expire", key, ttl))

    async def execute(self):
        self.redis._check()
        results = []
        for op in self.ops:
            removed = 0
            kind, key = op[0], op[1]
            z = self.redis.z.setdefault(key, {})
            if kind == "zadd":
                for m, s in op[2].items():
                    if not (op[3] and m in z):
                        z[m] = s
                        removed += 1
            elif kind == "zrs":
                hi = op[3]
                for m in [m for m, s in z.items() if s <= hi]:
                    del z[m]
                    removed += 1
            elif kind == "zrr":
                start, stop = op[2], op[3]
                ordered = sorted(z.items(), key=lambda kv: kv[1])
                if stop < 0:
                    stop = len(ordered) + stop
                if stop >= start >= 0:
                    for m, _ in ordered[start : stop + 1]:
                        del z[m]
                        removed += 1
            results.append(removed)
        return results


def _event(device=DOOR_A, building=None, eid=None, age=0, etype="access.denied"):
    return Event(
        id=eid or str(uuid.uuid4()),
        type=etype,
        device_id=device,
        building_id=building,
        timestamp=datetime.now(timezone.utc) - timedelta(seconds=age),
    )


class CounterTestBase(unittest.TestCase):
    use_redis = True

    def setUp(self):
        counters.reset_state()
        self.redis = FakeRedis() if self.use_redis else None
        self.patcher = patch.object(counters, "get_redis", new=AsyncMock(return_value=self.redis))
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.addCleanup(counters.reset_state)

    def record(self, event, scopes=None):
        _run(counters.record_event(event, scopes or {"device": 3600, "building": 3600, "global": 3600}))

    def count(self, event, scope="device", window="5m", etype="access.denied"):
        out = _run(counters.get_counts(event, {(etype, scope, window)}))
        return out.get(counter_field_name(etype, scope, window))


class TestWindowedCounting(CounterTestBase):
    def test_current_event_is_included(self):
        e = _event()
        self.record(e)
        self.assertEqual(self.count(e), 1)

    def test_window_expiry(self):
        old = _event(age=400)  # 6m40s old
        self.record(old)
        self.record(_event())
        e = _event()
        self.record(e)
        self.assertEqual(self.count(e, window="1m"), 2)  # the 6m40s-old event is outside 1m and 5m
        self.assertEqual(self.count(e, window="5m"), 2)
        self.assertEqual(self.count(e, window="15m"), 3)

    def test_old_entries_are_trimmed_beyond_retention(self):
        self.record(_event(age=4000), {"device": 3600})
        self.record(_event(), {"device": 3600})
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.assertEqual(len(self.redis.z[key]), 1)

    def test_scope_separation(self):
        a1, a2, b1 = _event(DOOR_A, BUILDING), _event(DOOR_A, BUILDING), _event(DOOR_B, BUILDING)
        for e in (a1, a2, b1):
            self.record(e)
        self.assertEqual(self.count(a1, "device"), 2)
        self.assertEqual(self.count(b1, "device"), 1)
        self.assertEqual(self.count(b1, "building"), 3)
        self.assertEqual(self.count(b1, "global"), 3)

    def test_event_types_are_separate(self):
        self.record(_event(etype="access.denied"))
        other = _event(etype="access.forced")
        self.record(other)
        self.assertEqual(self.count(other, etype="access.forced"), 1)
        self.assertEqual(self.count(other, etype="access.denied"), 1)

    def test_missing_scope_field_is_skipped_without_raising(self):
        e = _event(device=None, building=None)
        self.record(e)
        self.assertIsNone(self.count(e, "device"))
        self.assertIsNone(self.count(e, "building"))
        self.assertEqual(self.count(e, "global"), 1)

    def test_replayed_event_id_is_not_double_counted(self):
        e = _event(eid="evt-1")
        self.record(e)
        self.record(e)
        self.record(_event(eid="evt-1"))  # same id, a replay
        self.assertEqual(self.count(e), 1)

    def test_events_without_an_id_are_each_counted(self):
        a = Event(id="", type="access.denied", device_id=DOOR_A)
        b = Event(id="test-event", type="access.denied", device_id=DOOR_A)
        self.record(a)
        self.record(b)
        self.assertEqual(self.count(a), 2)

    def test_per_key_cap_bounds_memory(self):
        with patch.object(counters.rule_engine_settings, "counter_max_entries", 10):
            for _ in range(25):
                self.record(_event(), {"device": 3600})
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.assertEqual(len(self.redis.z[key]), 10)


class TestRedisDownFallback(CounterTestBase):
    use_redis = False  # get_redis() returns None

    def test_fallback_counts_and_never_raises(self):
        e = _event()
        self.record(e)
        self.record(_event())
        self.assertEqual(self.count(e), 2)

    def test_fallback_dedupes_and_expires_and_separates_scopes(self):
        e = _event(eid="x")
        self.record(e)
        self.record(e)
        self.record(_event(DOOR_B))
        self.record(_event(age=400))
        self.assertEqual(self.count(e, window="5m"), 1)
        self.assertEqual(self.count(e, window="15m"), 2)
        self.assertEqual(self.count(_event(DOOR_B)), 1)

    def test_fallback_is_capped(self):
        with patch.object(counters.rule_engine_settings, "counter_max_entries", 10), patch.object(
            counters.rule_engine_settings, "counter_fallback_max_keys", 10
        ):
            for _ in range(40):
                self.record(_event(), {"device": 3600})
            self.assertLessEqual(len(counters._memory_counters[next(iter(counters._memory_counters))]), 10)
            for _ in range(30):
                self.record(_event(uuid.uuid4()), {"device": 3600})
            self.assertLessEqual(len(counters._memory_counters), 10)

    def test_the_counters_add_no_repetitive_outage_warnings(self):
        # The shared breaker owns the once-per-outage WARNING; counters stay quiet.
        with self.assertNoLogs(counters.logger, level="WARNING"):
            for _ in range(5):
                self.record(_event(), {"device": 300})


class TestRedisOutageMidRun(CounterTestBase):
    def test_command_failure_falls_back_then_resumes_from_redis_state(self):
        e1 = _event(eid="1")
        self.record(e1)
        self.assertEqual(self.count(e1), 1)

        self.redis.fail = True  # Redis dies mid-run: must not raise
        with self.assertNoLogs(counters.logger, level="WARNING"):
            self.record(_event(eid="2"))
        self.assertEqual(self.count(e1), 1)  # fallback holds only the outage event (event 2)

        self.redis.fail = False
        # Redis state is authoritative again: event 2 (seen only in memory) is not in it.
        self.assertEqual(self.count(e1), 1)
        self.record(_event(eid="3"))
        self.assertEqual(self.count(e1), 2)

    def test_latch_set_during_outage_is_honoured_after_redis_returns(self):
        self.redis.fail = True
        _run(counters.set_latch("r:d"))
        self.redis.fail = False
        self.assertTrue(_run(counters.is_latched("r:d")))  # not in Redis, but still latched
        _run(counters.clear_latch("r:d"))
        self.assertFalse(_run(counters.is_latched("r:d")))

    def test_latch_survives_via_memory_when_redis_down(self):
        self.redis.fail = True
        _run(counters.set_latch("r:d"))
        self.assertTrue(_run(counters.is_latched("r:d")))
        _run(counters.clear_latch("r:d"))
        self.assertFalse(_run(counters.is_latched("r:d")))


class TestWarnings(CounterTestBase):
    def test_missing_scope_field_warns_once_per_event_type_and_scope(self):
        with self.assertLogs(counters.logger, level="WARNING") as logs:
            for _ in range(4):
                self.record(_event(device=None, building=None), {"device": 300, "building": 300})
            self.record(_event(device=None, building=None, etype="access.forced"), {"device": 300})
        msgs = [m for m in logs.output if "scope_field_missing" in m]
        self.assertEqual(len(msgs), 3)  # denied/device, denied/building, forced/device
        self.assertEqual(len(set(msgs)), 3)

    def test_cap_trim_logs_warning_redis(self):
        with patch.object(counters.rule_engine_settings, "counter_max_entries", 10):
            for _ in range(10):
                self.record(_event(), {"device": 3600})
            with self.assertLogs(counters.logger, level="WARNING") as logs:
                self.record(_event(), {"device": 3600})
                self.record(_event(), {"device": 3600})  # rate-limited: no second line
        self.assertEqual(len([m for m in logs.output if "cap_trimmed" in m]), 1)

    def test_no_cap_warning_below_cap(self):
        with patch.object(counters.rule_engine_settings, "counter_max_entries", 10):
            with self.assertNoLogs(counters.logger, level="WARNING"):
                for _ in range(10):
                    self.record(_event(), {"device": 3600})


class TestCapWarningMemory(CounterTestBase):
    use_redis = False

    def test_cap_trim_logs_warning_in_fallback(self):
        with patch.object(counters.rule_engine_settings, "counter_max_entries", 10):
            for _ in range(10):
                self.record(_event(), {"device": 3600})
            with self.assertLogs(counters.logger, level="WARNING") as logs:
                self.record(_event(), {"device": 3600})
        self.assertTrue(any("cap_trimmed" in m for m in logs.output))


class TestFieldsAndCache(unittest.TestCase):
    def test_naming_and_parsing(self):
        self.assertEqual(counter_field_name("access.denied", "device", "5m"), "access_denied_device_5m")
        text = '{"field": "stats.access_denied_device_5m"} {{ stats.face_intruder_detected_global_24h }} stats.bogus_device_5m stats.access_denied_device_7m'
        self.assertEqual(
            parse_counter_refs(text),
            {("access.denied", "device", "5m"), ("face.intruder_detected", "global", "24h")},
        )

    def test_schema_lists_counter_fields_with_descriptions(self):
        fields = {p: label for p, label, _ in fields_for_event("access.denied")}
        self.assertIn("stats.access_denied_device_5m", fields)
        self.assertIn("stats.access_denied_global_24h", fields)
        self.assertEqual(sum(1 for p in fields if p.startswith("stats.")), 15)
        self.assertIn("includes this event", fields["stats.access_denied_building_1h"])
        self.assertFalse(any(p.startswith("stats.") for p, _, _ in fields_for_event(None)))

    def test_building_counters_hidden_for_event_types_without_building_id(self):
        denied = {p for p, _, _ in fields_for_event("access.denied")}
        self.assertIn("stats.access_denied_building_5m", denied)
        for event_type in ("vms.motion_detected", "vms.camera_offline"):
            paths = {p for p, _, _ in fields_for_event(event_type) if p.startswith("stats.")}
            self.assertEqual(len(paths), 10)  # device + global x 5 windows
            self.assertFalse(any("_building_" in p for p in paths))

    def test_counter_needs_cover_every_referenced_type_with_max_window(self):
        def rule(field, trigger="access.denied"):
            graph = {"nodes": [{"id": "c", "type": "condition", "position": POS,
                                "data": {"field": field, "op": "gte", "value": {"mode": "literal", "value": 3}}}],
                     "edges": []}
            return Rule(id=uuid.uuid4(), name="r", trigger_event=trigger, graph=graph, priority=1,
                        cooldown_seconds=0, version=1, enabled=True)

        needs = _build_counter_needs([
            rule("stats.access_denied_device_5m"),
            rule("stats.access_denied_device_1h"),
            rule("stats.access_denied_global_1m"),
            rule("stats.access_forced_building_15m", trigger="access.forced"),
            rule("payload.reason"),
        ])
        self.assertEqual(needs, {"access.denied": {"device": 3600, "global": 60}, "access.forced": {"building": 900}})
        self.assertEqual(_build_counter_needs([]), {})


if __name__ == "__main__":
    unittest.main()
