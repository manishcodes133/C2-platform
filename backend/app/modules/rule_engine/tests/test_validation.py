import unittest

from app.modules.rule_engine.engine.validation import validate_graph
from app.modules.rule_engine.schemas.graph import RuleGraph


def _graph(nodes, edges):
    return RuleGraph.model_validate({"nodes": nodes, "edges": edges})


def _trigger(node_id="t1", event="access.denied"):
    return {"id": node_id, "type": "trigger", "position": {"x": 0, "y": 0}, "data": {"event": event}}


def _condition(node_id="c1", field="payload.reason", op="eq", value=None):
    return {
        "id": node_id,
        "type": "condition",
        "position": {"x": 0, "y": 0},
        "data": {"field": field, "op": op, "value": value or {"mode": "literal", "value": "unknown_face"}},
    }


def _action(node_id="a1", action_type="create_alert", **params):
    data = {"type": action_type, **params}
    return {"id": node_id, "type": "action", "position": {"x": 0, "y": 0}, "data": data}


class TestGraphValidation(unittest.TestCase):
    def test_valid_simple_trigger_condition_action(self):
        graph = _graph(
            nodes=[_trigger(), _condition(), _action(severity="HIGH", title="Denied")],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a1", "sourceHandle": "true"},
            ],
        )
        result = validate_graph(graph)
        self.assertTrue(result.valid, result.errors)
        self.assertEqual(result.trigger_event, "access.denied")

    def test_missing_trigger(self):
        graph = _graph(nodes=[_condition()], edges=[])
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("exactly one trigger" in e.message for e in result.errors))

    def test_multiple_triggers(self):
        graph = _graph(nodes=[_trigger("t1"), _trigger("t2")], edges=[])
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("exactly one trigger" in e.message for e in result.errors))

    def test_unknown_event_type(self):
        graph = _graph(nodes=[_trigger(event="totally.made.up")], edges=[])
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("Unknown event type" in e.message for e in result.errors))

    def test_cycle_detected(self):
        graph = _graph(
            nodes=[_trigger(), _condition("c1"), _condition("c2")],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "c2", "sourceHandle": "true"},
                {"id": "e3", "source": "c2", "target": "c1", "sourceHandle": "true"},
            ],
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("cycle" in e.message for e in result.errors))

    def test_orphan_node_unreachable_from_trigger(self):
        graph = _graph(
            nodes=[_trigger(), _action("a1", severity="HIGH", title="x")],
            edges=[],
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any(e.node_id == "a1" and "not reachable" in e.message for e in result.errors))

    def test_unknown_operator_rejected(self):
        graph = _graph(nodes=[_trigger(), _condition(op="__import__")], edges=[
            {"id": "e1", "source": "t1", "target": "c1"},
        ])
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("operator" in e.message.lower() for e in result.errors))

    def test_field_outside_allowlist_rejected(self):
        graph = _graph(nodes=[_trigger(), _condition(field="secrets.api_key")], edges=[
            {"id": "e1", "source": "t1", "target": "c1"},
        ])
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("not in the allowed list" in e.message for e in result.errors))

    def test_action_missing_required_param(self):
        graph = _graph(
            nodes=[_trigger(), _condition(), _action(severity="HIGH")],  # missing 'title'
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a1", "sourceHandle": "true"},
            ],
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("missing required param 'title'" in e.message for e in result.errors))

    def test_unknown_action_type_rejected(self):
        graph = _graph(
            nodes=[_trigger(), _action("a1", action_type="delete_database")],
            edges=[{"id": "e1", "source": "t1", "target": "a1"}],
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("Unknown action type" in e.message for e in result.errors))

    def test_condition_missing_true_false_handle(self):
        graph = _graph(
            nodes=[_trigger(), _condition("c1"), _action("a1", severity="HIGH", title="x")],
            edges=[
                {"id": "e1", "source": "t1", "target": "c1"},
                {"id": "e2", "source": "c1", "target": "a1"},  # no sourceHandle
            ],
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("true'/'false' handles" in e.message for e in result.errors))

class TestAttachSopAndLiveTrigger(unittest.TestCase):
    def _edges(self, *pairs):
        return [{"id": f"e{i}", "source": s, "target": t} for i, (s, t) in enumerate(pairs)]

    def test_attach_sop_after_create_alert_is_valid(self):
        graph = _graph(
            [_trigger(), _action("a1", severity="HIGH", title="x"), _action("a2", "attach_sop", sop_code="SOP_ALERT_RESPONSE")],
            self._edges(("t1", "a1"), ("a1", "a2")),
        )
        result = validate_graph(graph)
        self.assertTrue(result.valid, result.errors)

    def test_attach_sop_without_create_alert_is_an_error(self):
        graph = _graph([_trigger(), _action("a2", "attach_sop", sop_code="SOP_ALERT_RESPONSE")], self._edges(("t1", "a2")))
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any(e.node_id == "a2" and "Create Alert before it" in e.message for e in result.errors))

    def test_attach_sop_reachable_on_a_path_without_create_alert_is_an_error(self):
        graph = _graph(
            [_trigger(), _action("a1", severity="HIGH", title="x"), _action("a2", "attach_sop", sop_code="SOP_ALERT_RESPONSE")],
            self._edges(("t1", "a1"), ("t1", "a2"), ("a1", "a2")),
        )
        self.assertFalse(validate_graph(graph).valid)

    def test_unknown_sop_is_rejected_with_available_list(self):
        graph = _graph(
            [_trigger(), _action("a1", severity="HIGH", title="x"), _action("a2", "attach_sop", sop_code="NOPE")],
            self._edges(("t1", "a1"), ("a1", "a2")),
        )
        result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("Unknown SOP 'NOPE'" in e.message and "SOP_ALERT_RESPONSE" in e.message for e in result.errors))

    def test_a_listed_but_not_live_event_is_rejected(self):
        from unittest.mock import patch

        graph = _graph([_trigger(event="device.offline"), _action("a1", severity="HIGH", title="x")], self._edges(("t1", "a1")))
        with patch("app.modules.rule_engine.engine.validation.LIVE_EVENT_TYPES", frozenset({"access.denied"})):
            result = validate_graph(graph)
        self.assertFalse(result.valid)
        self.assertTrue(any("is not active yet" in e.message for e in result.errors))

    def test_removed_events_are_unknown(self):
        for event in ("device.online", "vms.motion_detected", "vms.camera_offline"):
            graph = _graph([_trigger(event=event), _action("a1", severity="HIGH", title="x")], self._edges(("t1", "a1")))
            result = validate_graph(graph)
            self.assertFalse(result.valid, event)
            self.assertTrue(any(f"Unknown event type: {event}" in e.message for e in result.errors), event)

    def test_live_trigger_event_is_accepted(self):
        graph = _graph([_trigger(event="device.offline"), _action("a1", severity="HIGH", title="x")], self._edges(("t1", "a1")))
        self.assertTrue(validate_graph(graph).valid)


if __name__ == "__main__":
    unittest.main()