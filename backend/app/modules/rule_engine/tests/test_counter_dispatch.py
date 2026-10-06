"""End-to-end through dispatcher._process_event: dedupe -> count -> evaluate,
with a fake Redis and the action executor patched (no database)."""

import asyncio
import unittest
import uuid
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine import cooldown, counters, dispatcher
from app.modules.rule_engine.engine.cache import _build_counter_needs
from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.models.rule import Rule
from app.modules.rule_engine.tests.test_counters import FakeRedis

DOOR_A = uuid.uuid4()
DOOR_B = uuid.uuid4()
POS = {"x": 0, "y": 0}


def _run(coro):
    return asyncio.run(coro)


def _counter_graph(threshold=3, window="5m", scope="device"):
    """access.denied AND stats.access_denied_<scope>_<window> >= threshold -> notify."""
    return {
        "nodes": [
            {"id": "t1", "type": "trigger", "position": POS, "data": {"event": "access.denied"}},
            {"id": "c1", "type": "condition", "position": POS,
             "data": {"field": "payload.reason", "op": "eq", "value": {"mode": "literal", "value": "denied"}}},
            {"id": "c2", "type": "condition", "position": POS,
             "data": {"field": f"stats.access_denied_{scope}_{window}", "op": "gte",
                      "value": {"mode": "literal", "value": threshold}}},
            {"id": "l1", "type": "logic", "position": POS, "data": {"op": "and"}},
            {"id": "a1", "type": "action", "position": POS, "data": {"type": "notify", "message": "burst"}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "target": "c1"},
            {"id": "e2", "source": "t1", "target": "c2"},
            {"id": "e3", "source": "c1", "target": "l1", "sourceHandle": "true"},
            {"id": "e4", "source": "c2", "target": "l1", "sourceHandle": "true"},
            {"id": "e5", "source": "l1", "target": "a1", "sourceHandle": "true"},
        ],
    }


def _plain_graph(reason="denied"):
    return {
        "nodes": [
            {"id": "t1", "type": "trigger", "position": POS, "data": {"event": "access.denied"}},
            {"id": "c1", "type": "condition", "position": POS,
             "data": {"field": "payload.reason", "op": "eq", "value": {"mode": "literal", "value": reason}}},
            {"id": "a1", "type": "action", "position": POS, "data": {"type": "notify", "message": "plain"}},
        ],
        "edges": [
            {"id": "e1", "source": "t1", "target": "c1"},
            {"id": "e2", "source": "c1", "target": "a1", "sourceHandle": "true"},
        ],
    }


def _rule(graph, cooldown_seconds=0):
    return Rule(id=uuid.uuid4(), name="r", trigger_event="access.denied", graph=graph, priority=100,
                cooldown_seconds=cooldown_seconds, version=1, enabled=True)


BUILDING_X = uuid.uuid4()
BUILDING_Y = uuid.uuid4()


def _event(device=DOOR_A, reason="denied", age=0, building=None):
    return Event(id=str(uuid.uuid4()), type="access.denied", device_id=device, building_id=building,
                 payload={"reason": reason},
                 timestamp=datetime.now(timezone.utc) - timedelta(seconds=age))


class DispatchBase(unittest.TestCase):
    redis_available = True

    def setUp(self):
        counters.reset_state()
        cooldown._memory_cooldowns.clear()
        cooldown._memory_dedup.clear()
        self.redis = FakeRedis() if self.redis_available else None
        self.rules: list = []
        self.fired = AsyncMock(return_value={"ok": True})
        self.db = MagicMock()
        self.db.add = MagicMock()
        self.db.commit = AsyncMock()

        class _Session:
            def __init__(session_self):
                pass

            async def __aenter__(session_self):
                return self.db

            async def __aexit__(session_self, *exc):
                return False

        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch("app.database.AsyncSessionLocal", new=_Session))
        for module in (counters, cooldown):
            stack.enter_context(patch.object(module, "get_redis", new=AsyncMock(return_value=self.redis)))
        stack.enter_context(patch.object(dispatcher, "get_enabled_rules_for_event",
                                         new=AsyncMock(side_effect=lambda db, t: list(self.rules))))
        stack.enter_context(patch.object(dispatcher, "get_counter_needs", new=lambda: _build_counter_needs(self.rules)))
        stack.enter_context(patch("app.modules.rule_engine.engine.walker.run_action", new=self.fired))
        self.addCleanup(counters.reset_state)

    def process(self, event):
        _run(dispatcher._process_event(event))

    def fire_count(self):
        return self.fired.await_count

    def logged_matches(self):
        return [c.args[0] for c in self.db.add.call_args_list if c.args[0].matched]


class TestFireOncePerCrossing(DispatchBase):
    def test_three_events_fire_exactly_once_not_on_one_or_two(self):
        self.rules = [_rule(_counter_graph())]
        self.process(_event())
        self.process(_event())
        self.assertEqual(self.fire_count(), 0)
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)
        self.process(_event())
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)  # still above threshold: no re-fire

    def test_different_device_does_not_share_the_count(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(2):
            self.process(_event(DOOR_A))
        for _ in range(2):
            self.process(_event(DOOR_B))
        self.assertEqual(self.fire_count(), 0)
        self.process(_event(DOOR_A))
        self.assertEqual(self.fire_count(), 1)
        self.process(_event(DOOR_B))
        self.assertEqual(self.fire_count(), 2)  # B crosses on its own count

    def test_rearms_after_count_drops_below_threshold(self):
        self.rules = [_rule(_counter_graph(window="1m"))]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)
        # Window expiry: old events no longer count. A single fresh event sees
        # count 1 (< 3): not matched, latch clears.
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.redis.z[key].clear()
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)
        self.process(_event())
        self.process(_event())  # crosses again
        self.assertEqual(self.fire_count(), 2)

    def test_cooldown_and_latch_together_one_alert(self):
        self.rules = [_rule(_counter_graph(), cooldown_seconds=60)]
        for _ in range(6):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)

    def test_cooldown_does_not_starve_the_events_being_counted(self):
        # Ordinary rules burn their cooldown on every event; a counter rule must
        # not, or events 2 and 3 would never be evaluated and "3 in 5m" never fires.
        self.rules = [_rule(_counter_graph(), cooldown_seconds=300)]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)

    def test_crossing_suppressed_by_cooldown_is_spent_not_deferred(self):
        rule = _rule(_counter_graph(), cooldown_seconds=300)
        self.rules = [rule]
        _run(cooldown.check_and_set_cooldown(f"{rule.id}:{DOOR_A}", 300))  # cooldown already active
        for _ in range(4):
            self.process(_event())
        self.assertEqual(self.fire_count(), 0)  # crossing consumed by cooldown; later events don't fire it

    def test_expired_old_events_do_not_count_toward_threshold(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(5):
            self.process(_event(age=400))  # outside the 5m window
        self.assertEqual(self.fire_count(), 0)
        self.process(_event())
        self.process(_event())
        self.assertEqual(self.fire_count(), 0)
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)

    def test_replayed_event_id_does_not_double_count(self):
        self.rules = [_rule(_counter_graph())]
        e = _event()
        self.process(e)
        # The dispatcher's dedup window is 5 min; bypass it to prove the counter
        # itself ignores a replay too.
        for _ in range(3):
            _run(counters.record_event(e, {"device": 300}))
        self.process(_event())
        self.assertEqual(self.fire_count(), 0)  # 2 distinct ids, not 5


class TestLatchRearmRules(DispatchBase):
    def test_other_condition_false_while_count_high_does_not_rearm(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)
        # c1 (reason) fails while the counter condition stays true (count >= 3).
        for _ in range(2):
            self.process(_event(reason="other"))
        self.process(_event())  # c1 true again, count still >= 3
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)  # no second alert

    def test_counter_condition_false_rearms(self):
        self.rules = [_rule(_counter_graph(window="1m"))]
        for _ in range(3):
            self.process(_event())
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.redis.z[key].clear()  # window expired
        self.process(_event(reason="other"))  # counter cond false (count 1), c1 false too
        for _ in range(2):
            self.process(_event())
        self.assertEqual(self.fire_count(), 2)

    def test_latch_is_per_rule(self):
        r1, r2 = _rule(_counter_graph()), _rule(_counter_graph())
        self.rules = [r1, r2]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 2)  # each rule fires once, independently
        latch_keys = [k for k in self.redis.kv if k.startswith("rule_engine:latch:")]
        self.assertEqual(len(latch_keys), 2)
        self.assertTrue(any(str(r1.id) in k for k in latch_keys) and any(str(r2.id) in k for k in latch_keys))

    def _scope_case(self, scope, a, b):
        """a and b are two distinct scope values; events carry both ids."""
        rule = _rule(_counter_graph(scope=scope))
        self.rules = [rule]

        def ev(dev, bld):
            return _event(device=dev, building=bld)

        a_dev, a_bld = a
        b_dev, b_bld = b
        for _ in range(2):
            self.process(ev(a_dev, a_bld))
        self.assertEqual(self.fire_count(), 0)
        self.process(ev(a_dev, a_bld))
        self.assertEqual(self.fire_count(), 1)
        for _ in range(3):
            self.process(ev(a_dev, a_bld))
        self.assertEqual(self.fire_count(), 1)  # fire once per crossing
        return rule, b_dev, b_bld

    def test_device_scope(self):
        rule, b_dev, b_bld = self._scope_case("device", (DOOR_A, BUILDING_X), (DOOR_B, BUILDING_X))
        for _ in range(3):
            self.process(_event(device=b_dev, building=b_bld))  # same building, other door
        self.assertEqual(self.fire_count(), 2)
        self.assertTrue(any(f"{rule.id}:{DOOR_A}" in k for k in self.redis.kv))
        self.assertTrue(any(f"{rule.id}:{DOOR_B}" in k for k in self.redis.kv))

    def test_building_scope(self):
        rule, b_dev, b_bld = self._scope_case("building", (DOOR_A, BUILDING_X), (DOOR_B, BUILDING_Y))
        # Same building, different door still shares the count -> already latched.
        self.process(_event(device=DOOR_B, building=BUILDING_X))
        self.assertEqual(self.fire_count(), 1)
        for _ in range(3):
            self.process(_event(device=b_dev, building=b_bld))  # other building
        self.assertEqual(self.fire_count(), 2)
        self.assertTrue(any(f"{rule.id}:{BUILDING_X}" in k for k in self.redis.kv))
        self.assertTrue(any(f"{rule.id}:{BUILDING_Y}" in k for k in self.redis.kv))

    def test_global_scope(self):
        rule, b_dev, b_bld = self._scope_case("global", (DOOR_A, None), (DOOR_B, None))
        # Other door, same global count: still latched, no second alert.
        for _ in range(3):
            self.process(_event(device=b_dev, building=b_bld))
        self.assertEqual(self.fire_count(), 1)
        self.assertTrue(any(f"{rule.id}:global" in k for k in self.redis.kv))

    def test_building_scope_with_no_building_id_never_fires_and_never_raises(self):
        self.rules = [_rule(_counter_graph(scope="building"))]
        for _ in range(5):
            self.process(_event(building=None))  # what real access.denied events carry today
        self.assertEqual(self.fire_count(), 0)


class TestCountersWithoutMatchingRules(DispatchBase):
    def test_counters_update_even_when_rule_does_not_match(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(2):
            self.process(_event(reason="other"))  # c1 fails: rule never matches
        self.assertEqual(self.fire_count(), 0)
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.assertEqual(len(self.redis.z[key]), 2)
        self.process(_event())  # third event: count is 3, reason matches
        self.assertEqual(self.fire_count(), 1)

    def test_events_counted_when_no_rule_triggers_on_the_type(self):
        forced_rule = _rule(_counter_graph())
        forced_rule.trigger_event = "access.forced"  # cached under another trigger
        self.rules = [forced_rule]
        # Dispatcher asks the cache for access.denied rules: patch it to return none,
        # while the counter needs (derived from all enabled rules) still ask for denials.
        with patch.object(dispatcher, "get_enabled_rules_for_event", new=AsyncMock(return_value=[])):
            for _ in range(2):
                self.process(_event())
        key = counters._counter_key("access.denied", "device", str(DOOR_A))
        self.assertEqual(len(self.redis.z[key]), 2)

    def test_nothing_counted_when_no_rule_references_the_type(self):
        self.rules = [_rule(_plain_graph())]
        self.process(_event())
        self.assertEqual(self.redis.z, {})


class TestIsolationAndUnchangedRules(DispatchBase):
    def test_bad_rule_does_not_block_others(self):
        bad = _rule(None)
        bad_counter = _rule({"nodes": "garbage", "edges": []})
        bad_counter.graph = {"nodes": "stats.access_denied_device_5m"}  # refs counters but invalid
        good = _rule(_plain_graph())
        self.rules = [bad, bad_counter, good]
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)  # the good rule still ran

    def test_non_matching_event_does_not_consume_the_cooldown(self):
        self.rules = [_rule(_plain_graph(), cooldown_seconds=60)]
        self.process(_event(reason="nope"))  # fails the condition: no action reached
        self.process(_event())  # matches: must still fire
        self.assertEqual(self.fire_count(), 1)

    def test_match_then_match_within_cooldown_fires_once(self):
        self.rules = [_rule(_plain_graph(), cooldown_seconds=60)]
        self.process(_event())
        self.process(_event())
        self.assertEqual(self.fire_count(), 1)

    def test_cooldown_is_per_device_and_expires(self):
        rule = _rule(_plain_graph(), cooldown_seconds=60)
        self.rules = [rule]
        self.process(_event(device=DOOR_A))
        self.process(_event(device=DOOR_B))  # a different device has its own cooldown
        self.assertEqual(self.fire_count(), 2)
        self.redis.kv.clear()  # cooldown over
        self.process(_event(device=DOOR_A))
        self.assertEqual(self.fire_count(), 3)

    def test_two_matching_events_racing_for_the_cooldown_fire_once(self):
        rule = _rule(_plain_graph(), cooldown_seconds=60)
        self.rules = [rule]

        async def both():
            await asyncio.gather(
                dispatcher._process_cooldown_rule(self.db, rule, _event()),
                dispatcher._process_cooldown_rule(self.db, rule, _event()),
            )

        _run(both())
        self.assertEqual(self.fire_count(), 1)  # SET NX is the single winner

    def test_cooldown_without_redis_behaves_the_same(self):
        rule = _rule(_plain_graph(), cooldown_seconds=60)
        self.rules = [rule]
        with patch.object(cooldown, "get_redis", new=AsyncMock(return_value=None)):
            self.process(_event(reason="nope"))
            self.process(_event())
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)

    def test_ordinary_rule_fires_every_matching_event_without_cooldown(self):
        self.rules = [_rule(_plain_graph())]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 3)  # no latch for non-counter rules


class TestActionFailureIsLogged(DispatchBase):
    def test_failed_action_writes_error_and_failed_status_into_the_log_row(self):
        self.fired.side_effect = RuntimeError("create_alert exploded")
        self.rules = [_rule(_plain_graph())]
        self.process(_event())
        rows = [c.args[0] for c in self.db.add.call_args_list]
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertTrue(row.matched)
        self.assertIn("create_alert exploded", row.error)
        self.assertEqual(row.actions_run[0]["status"], "failed")
        self.assertIn("create_alert exploded", row.actions_run[0]["error"])

    def test_successful_run_has_no_error(self):
        self.rules = [_rule(_plain_graph())]
        self.process(_event())
        row = self.db.add.call_args_list[0].args[0]
        self.assertIsNone(row.error)
        self.assertEqual(row.actions_run[0]["status"], "ok")


class TestRedisDown(DispatchBase):
    redis_available = False

    def test_ingestion_works_and_no_repeated_alerts_without_redis(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)  # latch lives in memory too

    def test_outage_mid_run_never_raises_and_no_repeat(self):
        self.rules = [_rule(_counter_graph())]
        for _ in range(3):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)

        # Redis dies after the crossing: fallback has empty counters, so the next
        # events see small counts (undercount) and do not re-fire.
        self.redis = FakeRedis()
        self.redis.fail = True
        for module in (counters, cooldown):
            patch.object(module, "get_redis", new=AsyncMock(return_value=self.redis)).start()
        self.addCleanup(patch.stopall)
        for _ in range(2):
            self.process(_event())
        self.assertEqual(self.fire_count(), 1)


if __name__ == "__main__":
    unittest.main()
