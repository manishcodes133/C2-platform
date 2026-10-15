import asyncio
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.rule_engine.service import RuleService, RuleValidationError

POS = {"x": 0, "y": 0}
GOOD = {
    "nodes": [
        {"id": "t", "type": "trigger", "position": POS, "data": {"event": "access.denied"}},
        {"id": "a", "type": "action", "position": POS, "data": {"type": "notify", "message": "m"}},
    ],
    "edges": [{"id": "e", "source": "t", "target": "a"}],
}
BAD = {"nodes": [{"id": "a", "type": "action", "position": POS, "data": {"type": "notify", "message": "m"}}], "edges": []}
LIVE = {"nodes": [GOOD["nodes"][0]], "edges": []}  # currently-live graph (any)


class FakeSession:
    def __init__(self, snapshot_graph):
        self.snapshot = SimpleNamespace(graph=snapshot_graph)
        self.added = []
        self.commits = 0

    async def execute(self, stmt):
        snap = self.snapshot
        return SimpleNamespace(scalar_one_or_none=lambda: snap)

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.commits += 1

    async def refresh(self, obj):
        pass


def _rule(enabled):
    return SimpleNamespace(
        id=uuid.uuid4(), enabled=enabled, graph=LIVE, version=5, trigger_event="access.denied", updated_by=None
    )


def _restore(rule, snapshot_graph):
    session = FakeSession(snapshot_graph)
    service = RuleService(session)
    service.get_rule = AsyncMock(return_value=rule)
    with patch("app.modules.rule_engine.service.invalidate_cache", new=AsyncMock()), patch(
        "app.modules.rule_engine.service.audit.log"
    ):
        try:
            result = asyncio.run(service.restore_version(rule.id, 2, None))
            return session, result, None
        except RuleValidationError as exc:
            return session, None, exc


class TestRestoreValidation(unittest.TestCase):
    def test_invalid_graph_into_enabled_rule_is_rejected_and_nothing_changes(self):
        rule = _rule(enabled=True)
        session, result, exc = _restore(rule, BAD)
        self.assertIsNotNone(exc)
        self.assertTrue(any("not reachable" in e.message for e in exc.result.errors))
        self.assertEqual((rule.graph, rule.version), (LIVE, 5))
        self.assertEqual(session.added, [])
        self.assertEqual(session.commits, 0)

    def test_valid_graph_into_enabled_rule_restores_as_new_version(self):
        rule = _rule(enabled=True)
        session, result, exc = _restore(rule, GOOD)
        self.assertIsNone(exc)
        self.assertEqual((rule.graph, rule.version), (GOOD, 6))
        self.assertEqual(len(session.added), 1)  # the live graph is kept in history

    def test_invalid_graph_into_disabled_rule_is_allowed(self):
        rule = _rule(enabled=False)
        session, result, exc = _restore(rule, BAD)
        self.assertIsNone(exc)
        self.assertEqual((rule.graph, rule.version), (BAD, 6))

    def test_unreadable_snapshot_into_enabled_rule_is_rejected(self):
        rule = _rule(enabled=True)
        _, _, exc = _restore(rule, {"nodes": "garbage"})
        self.assertIsNotNone(exc)
        self.assertEqual(rule.version, 5)


class TestUpdateDescription(unittest.TestCase):
    def _update(self, rule, **fields):
        from app.modules.rule_engine.schemas.rule import RuleUpdate

        session = FakeSession(GOOD)
        service = RuleService(session)
        service.get_rule = AsyncMock(return_value=rule)
        rule.name, rule.priority, rule.cooldown_seconds = "n", 100, 0
        rule.description = "old text"
        with patch("app.modules.rule_engine.service.invalidate_cache", new=AsyncMock()), patch(
            "app.modules.rule_engine.service.audit.log"
        ):
            asyncio.run(service.update_rule(rule.id, RuleUpdate(**fields), None))
        return rule

    def test_empty_description_clears_it(self):
        self.assertIsNone(self._update(_rule(True), description="").description)

    def test_description_can_be_changed(self):
        self.assertEqual(self._update(_rule(True), description="new").description, "new")

    def test_omitted_description_is_left_alone(self):
        self.assertEqual(self._update(_rule(True), name="renamed").description, "old text")


if __name__ == "__main__":
    unittest.main()
