import asyncio
import itertools
import unittest

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.engine.validation import validate_graph
from app.modules.rule_engine.engine.walker import MAX_NODES_PER_RUN, walk_graph
from app.modules.rule_engine.schemas.graph import RuleGraph

POS = {"x": 0, "y": 0}


def _graph(nodes, edges):
    return RuleGraph.model_validate({"nodes": nodes, "edges": edges})


def _trigger():
    return {"id": "t1", "type": "trigger", "position": POS, "data": {"event": "access.denied"}}


def _cond(node_id, field="payload.a", op="eq", value=1):
    return {
        "id": node_id,
        "type": "condition",
        "position": POS,
        "data": {"field": field, "op": op, "value": {"mode": "literal", "value": value}},
    }


def _logic(node_id, op):
    return {"id": node_id, "type": "logic", "position": POS, "data": {"op": op}}


def _action(node_id):
    return {"id": node_id, "type": "action", "position": POS, "data": {"type": "notify", "message": node_id}}


def _edge(eid, source, target, handle=None):
    return {"id": eid, "source": source, "target": target, "sourceHandle": handle}


async def _executor(action_type, params, context):
    return {"ok": True}


def _walk(graph, ctx):
    return asyncio.run(walk_graph(graph, ctx, _executor))


def _two_input_graph(op):
    return _graph(
        [_trigger(), _cond("c1", "payload.a"), _cond("c2", "payload.b"), _logic("l1", op),
         _action("a_true"), _action("a_false")],
        [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"),
         _edge("e3", "c1", "l1", "true"), _edge("e4", "c2", "l1", "true"),
         _edge("e5", "l1", "a_true", "true"), _edge("e6", "l1", "a_false", "false")],
    )


def _ran(result):
    return {a.params["message"] for a in result.actions_run}


class TestTruthTables(unittest.TestCase):
    def test_and_or_truth_tables(self):
        for op, fn in (("and", lambda a, b: a and b), ("or", lambda a, b: a or b)):
            for a, b in itertools.product([0, 1], repeat=2):
                result = _walk(_two_input_graph(op), {"payload": {"a": a, "b": b}})
                expected = "a_true" if fn(a, b) else "a_false"
                self.assertEqual(_ran(result), {expected}, f"{op}({a},{b})")
                logic = [r for r in result.node_results if r.node_id == "l1"][0]
                self.assertEqual(logic.result, bool(fn(a, b)))
                self.assertIsNone(logic.error)

    def test_logic_node_is_in_path_once_and_true_edges_recorded(self):
        result = _walk(_two_input_graph("and"), {"payload": {"a": 1, "b": 1}})
        self.assertEqual(result.path_taken.count("l1"), 1)
        for edge_id in ("e3", "e4", "e5"):
            self.assertIn(edge_id, result.edges_taken)
        self.assertNotIn("e6", result.edges_taken)

    def test_not_truth_table(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _logic("n1", "not"), _action("a_true"), _action("a_false")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "n1", "true"),
             _edge("e3", "n1", "a_true", "true"), _edge("e4", "n1", "a_false", "false")],
        )
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1}})), {"a_false"})
        # c1 false: its 'true' handle is not followed, so the input is False and NOT is True.
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 0}})), {"a_true"})

    def test_input_from_false_handle(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("l1", "and"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"),
             _edge("e3", "c1", "l1", "false"), _edge("e4", "c2", "l1", "true"),
             _edge("e5", "l1", "a", "true")],
        )
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 0, "b": 1}})), {"a"})
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 1}})), set())

    def test_chained_logic_nodes(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _cond("c3", "payload.c"),
             _logic("l1", "and"), _logic("l2", "or"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"), _edge("e3", "t1", "c3"),
             _edge("e4", "c1", "l1", "true"), _edge("e5", "c2", "l1", "true"),
             _edge("e6", "l1", "l2", "true"), _edge("e7", "c3", "l2", "true"),
             _edge("e8", "l2", "a", "true")],
        )
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 1, "c": 0}})), {"a"})
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 0, "c": 1}})), {"a"})
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 0, "c": 0}})), set())

    def test_logic_waits_for_slower_branch(self):
        # c2 sits behind c1, so it is visited a level after c1.
        graph = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("l1", "and"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "c2", "true"),
             _edge("e3", "c1", "l1", "true"), _edge("e4", "c2", "l1", "true"),
             _edge("e5", "l1", "a", "true")],
        )
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 1}})), {"a"})


class TestUnresolvedInputs(unittest.TestCase):
    def test_unvisited_input_counts_as_false(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("l1", "and"),
             _action("a_true"), _action("a_false")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "c2", "true"),
             _edge("e3", "c1", "l1", "false"), _edge("e4", "c2", "l1", "true"),
             _edge("e5", "l1", "a_true", "true"), _edge("e6", "l1", "a_false", "false")],
        )
        r = _walk(graph, {"payload": {"a": 0, "b": 1}})
        self.assertNotIn("c2", r.path_taken)  # c2 is never reached
        self.assertEqual(_ran(r), {"a_false"})  # AND(True, unvisited=False)

    def test_errored_input_counts_as_false(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b", op="bogus"), _logic("l1", "and"),
             _action("a_true"), _action("a_false")],
            [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"),
             _edge("e3", "c1", "l1", "true"), _edge("e4", "c2", "l1", "false"),
             _edge("e5", "l1", "a_true", "true"), _edge("e6", "l1", "a_false", "false")],
        )
        # c2 errors (result False, so its 'false' edge would otherwise read True).
        self.assertEqual(_ran(_walk(graph, {"payload": {"a": 1, "b": 1}})), {"a_false"})

    def test_wrong_arity_at_runtime_is_an_error_not_a_silent_pass(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _logic("l1", "and"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "l1", "true"), _edge("e3", "l1", "a", "true")],
        )
        r = _walk(graph, {"payload": {"a": 1}})
        logic = [x for x in r.node_results if x.node_id == "l1"][0]
        self.assertIn("at least 2 inputs", logic.error)
        self.assertEqual(r.actions_run, [])

    def test_cycle_through_logic_nodes_terminates_with_error(self):
        graph = _graph(
            [_trigger(), _cond("c1"), _logic("l1", "or"), _logic("l2", "or"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "l1", "true"), _edge("e3", "c1", "l2", "true"),
             _edge("e4", "l1", "l2", "true"), _edge("e5", "l2", "l1", "true"),
             _edge("e6", "l1", "a", "true")],
        )
        r = _walk(graph, {"payload": {"a": 1}})
        self.assertIn("cycle", r.error)
        self.assertEqual(r.actions_run, [])
        self.assertFalse(r.matched)

    def test_logic_nodes_count_towards_node_cap(self):
        nodes = [_trigger(), _cond("c0")]
        edges = [_edge("e0", "t1", "c0")]
        prev = "c0"
        for i in range(MAX_NODES_PER_RUN + 5):
            nodes.append(_logic(f"n{i}", "not"))
            edges.append(_edge(f"x{i}", prev, f"n{i}", "true"))
            prev = f"n{i}"
        r = _walk(_graph(nodes, edges), {"payload": {"a": 1}})
        self.assertLessEqual(len(r.path_taken), MAX_NODES_PER_RUN)
        self.assertIn("max node guard", r.error)


class TestDelayNodeStub(unittest.TestCase):
    def test_delay_node_is_reported_as_unsupported_and_stops_its_branch(self):
        graph = _graph(
            [_trigger(), {"id": "d1", "type": "delay", "position": POS, "data": {"seconds": 5}}, _action("a")],
            [_edge("e1", "t1", "d1"), _edge("e2", "d1", "a")],
        )
        r = _walk(graph, {})
        delay = [x for x in r.node_results if x.node_id == "d1"][0]
        self.assertEqual(delay.error, "'delay' nodes are not supported yet")
        self.assertEqual(r.actions_run, [])  # the branch behind it never runs


class TestLogicValidation(unittest.TestCase):
    def _msgs(self, graph, node_id):
        return [e.message for e in validate_graph(graph).errors if e.node_id == node_id]

    def test_valid_and_or_not_graphs(self):
        for op in ("and", "or"):
            self.assertTrue(validate_graph(_two_input_graph(op)).valid, op)
        graph = _graph(
            [_trigger(), _cond("c1"), _logic("n1", "not"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "n1", "true"), _edge("e3", "n1", "a", "true")],
        )
        self.assertTrue(validate_graph(graph).valid)

    def test_and_with_one_input_fails(self):
        g = _graph(
            [_trigger(), _cond("c1"), _logic("l1", "and"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "l1", "true"), _edge("e3", "l1", "a", "true")],
        )
        self.assertTrue(any("at least 2 inputs" in m for m in self._msgs(g, "l1")))

    def test_not_with_two_inputs_fails(self):
        g = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("n1", "not"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"), _edge("e3", "c1", "n1", "true"),
             _edge("e4", "c2", "n1", "true"), _edge("e5", "n1", "a", "true")],
        )
        self.assertTrue(any("exactly 1 input" in m for m in self._msgs(g, "n1")))

    def test_orphan_logic_node_fails(self):
        g = _graph([_trigger(), _logic("l1", "or")], [])
        msgs = self._msgs(g, "l1")
        self.assertTrue(any("not reachable" in m for m in msgs))
        self.assertTrue(any("at least 2 inputs" in m for m in msgs))

    def test_missing_or_wrong_output_handles_fail(self):
        base_nodes = [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("l1", "and"), _action("a")]
        base_edges = [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"),
                      _edge("e3", "c1", "l1", "true"), _edge("e4", "c2", "l1", "true")]
        self.assertTrue(any("no outgoing" in m for m in self._msgs(_graph(base_nodes, base_edges), "l1")))
        g2 = _graph(base_nodes, base_edges + [_edge("e5", "l1", "a")])
        self.assertTrue(any("'true'/'false' handles" in m for m in self._msgs(g2, "l1")))

    def test_input_without_handle_or_from_action_fails(self):
        g = _graph(
            [_trigger(), _cond("c1"), _cond("c2", "payload.b"), _logic("l1", "and"), _action("a"), _action("a2")],
            [_edge("e1", "t1", "c1"), _edge("e2", "t1", "c2"), _edge("e3", "c1", "l1"),
             _edge("e4", "c2", "l1", "true"), _edge("e5", "l1", "a", "true"),
             _edge("e6", "t1", "a2"), _edge("e7", "a2", "l1")],
        )
        msgs = self._msgs(g, "l1")
        self.assertTrue(any("'true' or 'false' handle" in m for m in msgs))
        self.assertTrue(any("must come from condition or logic" in m for m in msgs))

    def test_cycle_through_logic_fails_validation(self):
        g = _graph(
            [_trigger(), _cond("c1"), _logic("l1", "or"), _logic("l2", "or"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e2", "c1", "l1", "true"), _edge("e3", "c1", "l2", "true"),
             _edge("e4", "l1", "l2", "true"), _edge("e5", "l2", "l1", "true"), _edge("e6", "l1", "a", "true")],
        )
        res = validate_graph(g)
        self.assertFalse(res.valid)
        self.assertTrue(any("cycle" in e.message for e in res.errors))

    def test_input_from_unreachable_source_can_never_resolve(self):
        g = _graph(
            [_trigger(), _cond("c1"), _cond("island", "payload.b"), _logic("l1", "and"), _action("a")],
            [_edge("e1", "t1", "c1"), _edge("e3", "c1", "l1", "true"),
             _edge("e4", "island", "l1", "true"), _edge("e5", "l1", "a", "true")],
        )
        self.assertTrue(any("can never resolve" in m for m in self._msgs(g, "l1")))

    def test_unknown_logic_operator_still_rejected(self):
        g = _graph([_trigger(), _logic("l1", "xor")], [_edge("e1", "t1", "l1")])
        self.assertTrue(any("logic operator" in m for m in self._msgs(g, "l1")))


if __name__ == "__main__":
    unittest.main()
