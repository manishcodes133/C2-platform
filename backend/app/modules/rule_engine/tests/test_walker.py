import asyncio
import unittest
import uuid
from unittest.mock import AsyncMock, patch

# Instantiating any mapped class triggers SQLAlchemy to configure every
# mapper on the shared registry, including ones in other modules that
# reference each other by string (e.g. app.models.VMSCamera -> "VMSCameraEvent").
# app.main/alembic/env.py always import the full model set first; mirror
# that here so this test file can be run in isolation.
import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine.events import Event
from app.modules.rule_engine.engine.walker import (
    MAX_NODES_PER_RUN,
    evaluate_rule,
    evaluate_rules_for_event,
    walk_graph,
)
from app.modules.rule_engine.models.rule import Rule
from app.modules.rule_engine.schemas.graph import RuleGraph


def _graph(nodes, edges):
    return RuleGraph.model_validate({"nodes": nodes, "edges": edges})


def _trigger(node_id="t1", event="access.denied"):
    return {"id": node_id, "type": "trigger", "position": {"x": 0, "y": 0}, "data": {"event": event}}


def _condition(node_id, field, op, value):
    return {"id": node_id, "type": "condition", "position": {"x": 0, "y": 0}, "data": {"field": field, "op": op, "value": value}}


def _action(node_id, action_type="create_alert", **params):
    return {"id": node_id, "type": "action", "position": {"x": 0, "y": 0}, "data": {"type": action_type, **params}}


async def _noop_executor(action_type, params, context):
    return {"executed": True, "type": action_type}


def _run(coro):
    return asyncio.run(coro)


class TestWalkGraphBranching(unittest.TestCase):
    def test_condition_true_branch_runs_true_action_only(self):
        graph = _graph(
            nodes=[
                _trigger(),
                _condition("c1", "payload.reason", "eq", {"mode": "literal", "value": "unknown_face"}),
                _action("a_true", severity="HIGH", title="True branch"),
                _action("a_false", severity="LOW", title="False branch"),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a_true", "sourceHandle": "true"},
                {"id": "e3", "source": "c1", "target": "a_false", "sourceHandle": "false"},
            ],
        )
        context = {"payload": {"reason": "unknown_face"}}
        result = _run(walk_graph(graph, context, _noop_executor))

        self.assertTrue(result.matched)
        self.assertIn("a_true", result.path_taken)
        self.assertNotIn("a_false", result.path_taken)
        self.assertEqual(len(result.actions_run), 1)
        self.assertEqual(result.actions_run[0].node_id, "a_true")

    def test_condition_false_branch_runs_false_action_only(self):
        graph = _graph(
            nodes=[
                _trigger(),
                _condition("c1", "payload.reason", "eq", {"mode": "literal", "value": "unknown_face"}),
                _action("a_true", severity="HIGH", title="True branch"),
                _action("a_false", severity="LOW", title="False branch"),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a_true", "sourceHandle": "true"},
                {"id": "e3", "source": "c1", "target": "a_false", "sourceHandle": "false"},
            ],
        )
        context = {"payload": {"reason": "badge_lost"}}
        result = _run(walk_graph(graph, context, _noop_executor))

        self.assertIn("a_false", result.path_taken)
        self.assertNotIn("a_true", result.path_taken)

    def test_template_param_rendered_in_action(self):
        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="{{ building.name }} denied")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}],
        )
        context = {"building": {"name": "HQ"}}
        result = _run(walk_graph(graph, context, _noop_executor))
        self.assertEqual(result.actions_run[0].params["title"], "HQ denied")

    def test_no_action_reached_means_not_matched(self):
        graph = _graph(
            nodes=[_trigger(), _condition("c1", "payload.x", "eq", {"mode": "literal", "value": 1}), _action("a1", severity="HIGH", title="x")],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a1", "sourceHandle": "true"},
            ],
        )
        result = _run(walk_graph(graph, {}, _noop_executor))  # payload.x missing -> condition False -> no true-edge followed
        self.assertFalse(result.matched)
        self.assertEqual(result.actions_run, [])

    def test_action_handler_exception_does_not_abort_walk(self):
        async def boom(action_type, params, context):
            raise RuntimeError("action exploded")

        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="x"), _action("a2", severity="LOW", title="y")],
            edges=[
                {"id": "e1", "source": "t1", "target": "a1"},
                {"id": "e2", "source": "a1", "target": "a2"},
            ],
        )
        result = _run(walk_graph(graph, {}, boom))
        self.assertIn("a2", result.path_taken)
        action_results = [r for r in result.node_results if r.node_id == "a1"]
        self.assertIn("action exploded", action_results[0].error)


class TestActionFailureReporting(unittest.TestCase):
    def test_failed_action_is_recorded_with_status_error_and_walk_error(self):
        async def boom(action_type, params, context):
            raise RuntimeError("x" * 500)

        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="x")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}],
        )
        result = _run(walk_graph(graph, {}, boom))
        self.assertTrue(result.matched)  # an action was reached: "matched" semantics unchanged
        self.assertEqual(len(result.actions_run), 1)
        run = result.actions_run[0]
        self.assertEqual((run.node_id, run.status), ("a1", "failed"))
        self.assertEqual(len(run.error), 300)  # short
        self.assertTrue(result.error.startswith("action failed: create_alert (a1): "))

    def test_successful_action_has_ok_status_and_no_error(self):
        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="x")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}],
        )
        result = _run(walk_graph(graph, {}, _noop_executor))
        self.assertEqual(result.actions_run[0].status, "ok")
        self.assertIsNone(result.actions_run[0].error)
        self.assertIsNone(result.error)

    def test_one_failure_among_several_actions_lists_only_the_failed_one(self):
        async def flaky(action_type, params, context):
            if params.get("title") == "bad":
                raise ValueError("nope")
            return {"ok": True}

        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="bad"), _action("a2", severity="LOW", title="good")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}, {"id": "e2", "source": "a1", "target": "a2"}],
        )
        result = _run(walk_graph(graph, {}, flaky))
        self.assertEqual([(a.node_id, a.status) for a in result.actions_run], [("a1", "failed"), ("a2", "ok")])
        self.assertIn("a1", result.error)
        self.assertNotIn("a2", result.error)


class TestWalkGraphGuards(unittest.TestCase):
    def test_runtime_cycle_detection_terminates(self):
        # c1 -> c2 -> c1, both conditions always true — validation would
        # reject this at save time, but the walker must still not hang if it
        # ever sees one (defense in depth).
        graph = _graph(
            nodes=[
                _trigger(),
                _condition("c1", "a", "eq", {"mode": "literal", "value": None}),
                _condition("c2", "a", "eq", {"mode": "literal", "value": None}),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "c2", "sourceHandle": "true"},
                {"id": "e3", "source": "c2", "target": "c1", "sourceHandle": "true"},
            ],
        )
        # a resolves to None via missing field -> "eq" against literal None:
        # field not found -> condition False by our "missing field" rule, so
        # force it True by putting 'a' in context as None explicitly.
        context = {"a": None}
        result = _run(walk_graph(graph, context, _noop_executor))
        cycle_errors = [r for r in result.node_results if r.error and "cycle detected" in r.error]
        self.assertTrue(len(cycle_errors) >= 1)

    def test_max_node_guard_truncates_long_chain(self):
        chain_len = MAX_NODES_PER_RUN + 10
        nodes = [_trigger()]
        edges = []
        prev = "t1"
        for i in range(chain_len):
            node_id = f"a{i}"
            nodes.append(_action(node_id, severity="LOW", title="x"))
            edges.append({"id": f"e{i}", "source": prev, "target": node_id})
            prev = node_id
        graph = _graph(nodes=nodes, edges=edges)

        result = _run(walk_graph(graph, {}, _noop_executor))
        self.assertLessEqual(len(result.path_taken), MAX_NODES_PER_RUN)
        self.assertIsNotNone(result.error)
        self.assertIn("max node guard", result.error)

    def test_logic_and_delay_nodes_reported_not_crashed(self):
        graph = _graph(
            nodes=[_trigger(), {"id": "l1", "type": "logic", "position": {"x": 0, "y": 0}, "data": {"op": "and"}}],
            edges=[{"id": "e1", "source": "t1", "target": "l1"}],
        )
        result = _run(walk_graph(graph, {}, _noop_executor))
        logic_result = [r for r in result.node_results if r.node_id == "l1"][0]
        self.assertIn("at least 2 inputs", logic_result.error)


class TestEvaluateRulesForEvent(unittest.TestCase):
    def test_bad_rule_does_not_block_good_rule(self):
        bad_rule = Rule(id=uuid.uuid4(), name="Bad", trigger_event="access.denied", graph=None, priority=100, cooldown_seconds=0, version=1, enabled=False)
        good_graph = _graph(nodes=[_trigger()], edges=[]).model_dump(mode="json")
        good_rule = Rule(id=uuid.uuid4(), name="Good", trigger_event="access.denied", graph=good_graph, priority=100, cooldown_seconds=0, version=1, enabled=False)

        event = Event(type="access.denied", source="test")
        results = _run(evaluate_rules_for_event(None, event, [bad_rule, good_rule]))

        self.assertEqual(len(results), 2)
        self.assertIsNotNone(results[0].error)
        self.assertEqual(results[0].rule_id, str(bad_rule.id))
        self.assertIsNone(results[1].error)
        self.assertEqual(results[1].rule_id, str(good_rule.id))

    def test_evaluate_rule_dry_run_executes_nothing(self):
        graph = _graph(
            nodes=[_trigger(), _action("a1", action_type="create_alert", severity="HIGH", title="Should not run")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}],
        ).model_dump(mode="json")
        rule = Rule(id=uuid.uuid4(), name="Dry", trigger_event="access.denied", graph=graph, priority=100, cooldown_seconds=0, version=1, enabled=False)

        event = Event(type="access.denied", source="test")
        result = _run(evaluate_rule(None, rule, event, dry_run=True))

        self.assertTrue(result.matched)
        self.assertEqual(result.actions_run[0].result["would_run"], True)

    def test_dry_run_never_calls_the_real_attach_sop_handler(self):
        graph = _graph(
            nodes=[
                _trigger(),
                _action("a1", action_type="create_alert", severity="HIGH", title="x"),
                _action("a2", action_type="attach_sop", sop_code="SOP_ALERT_RESPONSE"),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "a1"},
                {"id": "e2", "source": "a1", "target": "a2"},
            ],
        ).model_dump(mode="json")
        rule = Rule(id=uuid.uuid4(), name="DrySop", trigger_event="access.denied", graph=graph, priority=100, cooldown_seconds=0, version=1, enabled=False)
        event = Event(type="access.denied", source="test")

        with patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop", new=AsyncMock()
        ) as mock_launch:
            result = _run(evaluate_rule(None, rule, event, dry_run=True))

        mock_launch.assert_not_called()
        self.assertTrue(result.matched)
        sop_action = [a for a in result.actions_run if a.type == "attach_sop"][0]
        self.assertEqual(sop_action.result["would_run"], True)


class TestPathHighlightingFields(unittest.TestCase):
    """edges_taken + condition reason/field_value/resolved_value — the data
    the Phase 5 test panel uses to highlight the executed path."""

    def test_edges_taken_follows_the_true_branch(self):
        graph = _graph(
            nodes=[
                _trigger(),
                _condition("c1", "payload.reason", "eq", {"mode": "literal", "value": "unknown_face"}),
                _action("a_true", severity="HIGH", title="x"),
                _action("a_false", severity="LOW", title="y"),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a_true", "sourceHandle": "true"},
                {"id": "e3", "source": "c1", "target": "a_false", "sourceHandle": "false"},
            ],
        )
        context = {"payload": {"reason": "unknown_face"}}
        result = _run(walk_graph(graph, context, _noop_executor))

        self.assertEqual(result.edges_taken, ["e1", "e2"])

    def test_edges_taken_follows_the_false_branch(self):
        graph = _graph(
            nodes=[
                _trigger(),
                _condition("c1", "payload.reason", "eq", {"mode": "literal", "value": "unknown_face"}),
                _action("a_true", severity="HIGH", title="x"),
                _action("a_false", severity="LOW", title="y"),
            ],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a_true", "sourceHandle": "true"},
                {"id": "e3", "source": "c1", "target": "a_false", "sourceHandle": "false"},
            ],
        )
        context = {"payload": {"reason": "badge_lost"}}
        result = _run(walk_graph(graph, context, _noop_executor))

        self.assertEqual(result.edges_taken, ["e1", "e3"])

    def test_condition_result_carries_reason_and_resolved_values(self):
        graph = _graph(
            nodes=[_trigger(), _condition("c1", "payload.reason", "eq", {"mode": "literal", "value": "unknown_face"})],
            edges=[{"id": "e1", "source": "t1", "target": "c1"}],
        )
        context = {"payload": {"reason": "unknown_face"}}
        result = _run(walk_graph(graph, context, _noop_executor))

        cond = [r for r in result.node_results if r.node_id == "c1"][0]
        self.assertTrue(cond.result)
        self.assertEqual(cond.field_value, "unknown_face")
        self.assertEqual(cond.resolved_value, "unknown_face")
        self.assertIn("payload.reason", cond.reason)
        self.assertIn("True", cond.reason)

    def test_condition_reason_explains_missing_field(self):
        graph = _graph(
            nodes=[_trigger(), _condition("c1", "payload.missing", "eq", {"mode": "literal", "value": "x"})],
            edges=[{"id": "e1", "source": "t1", "target": "c1"}],
        )
        result = _run(walk_graph(graph, {}, _noop_executor))

        cond = [r for r in result.node_results if r.node_id == "c1"][0]
        self.assertFalse(cond.result)
        self.assertIsNone(cond.field_value)
        self.assertIn("not found", cond.reason)


if __name__ == "__main__":
    unittest.main()
