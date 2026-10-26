"""Rule-builder Test and Validate clicks are noise in the audit log; every
rule create/update/enable/disable/delete/restore entry must still be recorded.

Run from backend/:  python -m unittest tests.test_audit_rule_dryruns_excluded
"""
import unittest

from app.audit.actions import ROUTE_ACTIONS
from app.audit.config import AuditSettings
from app.audit.middleware import _matches


class TestRuleDryRunsExcluded(unittest.TestCase):
    def setUp(self):
        self.cfg = AuditSettings()

    def test_test_and_validate_routes_are_excluded(self):
        self.assertTrue(_matches(self.cfg.exclude_patterns, "/api/rules/{rule_id}/test", "/api/rules/abc/test"))
        self.assertTrue(_matches(self.cfg.exclude_patterns, "/api/rules/validate", "/api/rules/validate"))

    def test_state_changing_rule_routes_are_still_recorded(self):
        routes = [
            ("POST", "/api/rules", "/api/rules"),
            ("PUT", "/api/rules/{rule_id}", "/api/rules/abc"),
            ("PATCH", "/api/rules/{rule_id}/enabled", "/api/rules/abc/enabled"),
            ("DELETE", "/api/rules/{rule_id}", "/api/rules/abc"),
            ("POST", "/api/rules/{rule_id}/versions/{version}/restore", "/api/rules/abc/versions/2/restore"),
        ]
        for method, template, path in routes:
            self.assertIn((method, template), ROUTE_ACTIONS)
            self.assertFalse(_matches(self.cfg.exclude_patterns, template, path), template)


if __name__ == "__main__":
    unittest.main()
