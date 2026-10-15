import unittest

from app.modules.rule_engine.engine.evaluator import evaluate_condition, get_field, resolve_dynamic_value


def _literal(value):
    return {"mode": "literal", "value": value}


def _field(ref):
    return {"mode": "field", "ref": ref}


def _template(value):
    return {"mode": "template", "value": value}


class TestGetField(unittest.TestCase):
    def test_resolves_nested_dotted_path(self):
        context = {"payload": {"reason": "unknown_face"}}
        found, value = get_field(context, "payload.reason")
        self.assertTrue(found)
        self.assertEqual(value, "unknown_face")

    def test_missing_field_returns_not_found(self):
        context = {"payload": {}}
        found, value = get_field(context, "payload.reason")
        self.assertFalse(found)
        self.assertIsNone(value)

    def test_empty_path_returns_not_found(self):
        found, _ = get_field({"a": 1}, "")
        self.assertFalse(found)


class TestResolveDynamicValue(unittest.TestCase):
    def test_literal(self):
        self.assertEqual(resolve_dynamic_value(_literal(5), {}), 5)

    def test_field_found(self):
        context = {"device": {"name": "Door 1"}}
        self.assertEqual(resolve_dynamic_value(_field("device.name"), context), "Door 1")

    def test_field_missing_returns_none(self):
        self.assertIsNone(resolve_dynamic_value(_field("device.name"), {}))

    def test_template(self):
        context = {"building": {"name": "HQ"}}
        self.assertEqual(resolve_dynamic_value(_template("{{ building.name }}"), context), "HQ")

    def test_non_dict_value_spec_passed_through(self):
        self.assertEqual(resolve_dynamic_value(42, {}), 42)


class TestEvaluateCondition(unittest.TestCase):
    def test_eq_true(self):
        context = {"payload": {"reason": "unknown_face"}}
        result, err = evaluate_condition(context, "payload.reason", "eq", _literal("unknown_face"))
        self.assertTrue(result)
        self.assertIsNone(err)

    def test_eq_false(self):
        context = {"payload": {"reason": "badge_lost"}}
        result, _ = evaluate_condition(context, "payload.reason", "eq", _literal("unknown_face"))
        self.assertFalse(result)

    def test_missing_field_is_false_with_reason(self):
        result, err = evaluate_condition({}, "payload.reason", "eq", _literal("x"))
        self.assertFalse(result)
        self.assertIn("not found", err)

    def test_type_mismatch_is_false_with_reason_not_raise(self):
        context = {"payload": {"count": "not-a-number"}}
        result, err = evaluate_condition(context, "payload.count", "gt", _literal(5))
        self.assertFalse(result)
        self.assertIn("type mismatch", err)

    def test_gt_numeric(self):
        context = {"stats": {"denials_5m": 10}}
        result, _ = evaluate_condition(context, "stats.denials_5m", "gt", _literal(5))
        self.assertTrue(result)

    def test_in_operator(self):
        context = {"event": {"type": "access.denied"}}
        result, _ = evaluate_condition(context, "event.type", "in", _literal(["access.denied", "access.forced"]))
        self.assertTrue(result)

    def test_not_in_operator(self):
        context = {"event": {"type": "access.granted"}}
        result, _ = evaluate_condition(context, "event.type", "not_in", _literal(["access.denied"]))
        self.assertTrue(result)

    def test_contains_operator(self):
        context = {"payload": {"message": "door forced open"}}
        result, _ = evaluate_condition(context, "payload.message", "contains", _literal("forced"))
        self.assertTrue(result)

    def test_starts_with_operator(self):
        context = {"event": {"type": "access.denied"}}
        result, _ = evaluate_condition(context, "event.type", "starts_with", _literal("access."))
        self.assertTrue(result)

    def test_ends_with_operator(self):
        context = {"event": {"type": "access.denied"}}
        result, _ = evaluate_condition(context, "event.type", "ends_with", _literal(".denied"))
        self.assertTrue(result)

    def test_between_operator(self):
        context = {"now": {"hour": 14}}
        result, _ = evaluate_condition(context, "now.hour", "between", _literal([9, 17]))
        self.assertTrue(result)

    def test_between_malformed_value_is_false_not_raise(self):
        context = {"now": {"hour": 14}}
        result, err = evaluate_condition(context, "now.hour", "between", _literal(14))
        self.assertFalse(result)
        self.assertIsNotNone(err)

    def test_exists_true_when_present(self):
        context = {"payload": {"reason": "x"}}
        result, _ = evaluate_condition(context, "payload.reason", "exists", _literal(True))
        self.assertTrue(result)

    def test_exists_true_when_expected_absent(self):
        result, _ = evaluate_condition({}, "payload.reason", "exists", _literal(False))
        self.assertTrue(result)

    def test_field_mode_value_comparison(self):
        context = {"payload": {"a": 5}, "settings": {"public": {"threshold": 5}}}
        result, _ = evaluate_condition(context, "payload.a", "eq", _field("settings.public.threshold"))
        self.assertTrue(result)

    def test_unknown_operator_is_false_not_raise(self):
        context = {"payload": {"a": 1}}
        result, err = evaluate_condition(context, "payload.a", "__import__", _literal(1))
        self.assertFalse(result)
        self.assertIsNotNone(err)

    def test_evaluation_never_raises_on_malformed_value_spec(self):
        context = {"payload": {"a": 1}}
        result, err = evaluate_condition(context, "payload.a", "eq", object())
        self.assertFalse(result)


if __name__ == "__main__":
    unittest.main()
