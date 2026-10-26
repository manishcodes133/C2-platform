import unittest

from app.modules.rule_engine.engine.evaluator import evaluate_condition


def _ctx(value):
    return {"payload": {"v": value}}


def _check(op, event_value, list_value):
    return evaluate_condition(_ctx(event_value), "payload.v", op, {"mode": "literal", "value": list_value})


class TestInNotInNumericEquivalence(unittest.TestCase):
    def test_number_in_list_of_text_digits(self):
        self.assertEqual(_check("in", 5, ["5", "6"]), (True, None))

    def test_text_digits_in_list_of_numbers(self):
        self.assertEqual(_check("in", "5", [5, 6]), (True, None))

    def test_numerically_equal_forms_match(self):
        self.assertEqual(_check("in", 5, ["5.0"]), (True, None))
        self.assertEqual(_check("in", "5.0", [5]), (True, None))
        self.assertEqual(_check("in", 5, [" 5 "]), (True, None))

    def test_not_in_follows(self):
        self.assertEqual(_check("not_in", 5, ["5"]), (False, None))
        self.assertEqual(_check("not_in", 7, ["5", "6"]), (True, None))

    def test_different_numbers_do_not_match(self):
        self.assertEqual(_check("in", 5, ["6"]), (False, None))

    def test_text_that_is_not_a_number_never_matches_a_number(self):
        self.assertEqual(_check("in", 5, ["five", ""]), (False, None))
        self.assertEqual(_check("in", "five", [5]), (False, None))

    def test_booleans_are_not_numbers(self):
        self.assertEqual(_check("in", True, ["1"]), (False, None))
        self.assertEqual(_check("in", True, [True]), (True, None))

    def test_plain_text_lists_behave_as_before(self):
        self.assertEqual(_check("in", "HIGH", ["HIGH", "CRITICAL"]), (True, None))
        self.assertEqual(_check("in", "high", ["HIGH"]), (False, None))  # still case-sensitive
        self.assertEqual(_check("in", "5", ["05"]), (False, None))  # text vs text stays exact

    def test_string_value_keeps_substring_semantics_and_number_value_stays_a_mismatch(self):
        self.assertEqual(_check("in", "HIGH", "HIGHEST"), (True, None))
        ok, err = _check("in", "HIGH", 5)
        self.assertFalse(ok)
        self.assertIn("not applicable", err)


if __name__ == "__main__":
    unittest.main()
