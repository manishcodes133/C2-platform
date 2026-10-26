import unittest

from app.modules.rule_engine.engine.templating import render_template


class TestTemplatingBasics(unittest.TestCase):
    def test_renders_field_reference(self):
        context = {"building": {"name": "HQ"}}
        self.assertEqual(render_template("{{ building.name }}", context), "HQ")

    def test_renders_arithmetic(self):
        self.assertEqual(render_template("{{ 7 * 7 }}", {}), "49")

    def test_empty_template_returns_empty_string(self):
        self.assertEqual(render_template("", {"a": 1}), "")

    def test_plain_text_passthrough(self):
        self.assertEqual(render_template("Door alarm", {}), "Door alarm")

    def test_undefined_variable_does_not_raise(self):
        # Default (non-strict) Undefined — renders empty rather than crashing.
        result = render_template("{{ nonexistent.deeply.nested }}", {})
        self.assertEqual(result, "")

    def test_malformed_syntax_does_not_raise(self):
        result = render_template("{{ unterminated", {})
        self.assertEqual(result, "")


class TestTemplatingSandboxEscape(unittest.TestCase):
    """Classic Jinja2 SSTI payloads — each must be neutralized (empty string
    output, no exception propagating), never achieve code execution."""

    def test_class_mro_subclasses_chain_blocked(self):
        payload = "{{ ''.__class__.__mro__[1].__subclasses__() }}"
        result = render_template(payload, {})
        self.assertEqual(result, "")

    def test_tuple_base_subclasses_chain_blocked(self):
        payload = "{{ ().__class__.__base__.__subclasses__() }}"
        result = render_template(payload, {})
        self.assertEqual(result, "")

    def test_list_class_bases_chain_blocked(self):
        payload = "{{ [].__class__.__bases__[0].__subclasses__() }}"
        result = render_template(payload, {})
        self.assertEqual(result, "")

    def test_context_object_dunder_access_blocked(self):
        # Even when the referenced object comes from our own context, dunder
        # attribute access must still be rejected by the sandbox.
        context = {"device": {"name": "Door 1"}}
        payload = "{{ device.__class__.__mro__ }}"
        result = render_template(payload, context)
        self.assertEqual(result, "")

    def test_init_globals_chain_blocked(self):
        payload = "{{ ''.__init__.__globals__ }}"
        result = render_template(payload, {})
        self.assertEqual(result, "")

    def test_for_loop_subclass_walk_blocked_or_empty(self):
        payload = "{% for c in ().__class__.__base__.__subclasses__() %}{{ c }}{% endfor %}"
        result = render_template(payload, {})
        self.assertEqual(result, "")

    def test_sandbox_violation_does_not_prevent_later_renders(self):
        render_template("{{ ''.__class__ }}", {})
        # The environment/module-level state must not be corrupted by a
        # blocked payload — a normal render right after must still work.
        self.assertEqual(render_template("{{ 1 + 1 }}", {}), "2")


if __name__ == "__main__":
    unittest.main()
