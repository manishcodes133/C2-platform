import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from app.modules.rule_engine.actions.attach_sop import attach_sop


SOP = {"sop_code": "SOP_ALERT_RESPONSE"}


def _run(coro):
    return asyncio.run(coro)


class FakeDb:
    """Minimal AsyncSession stand-in for the in_transaction()/commit() guard
    attach_sop needs before calling acknowledge_alert's own db.begin() —
    see attach_sop.py's module docstring for why that guard exists."""

    def __init__(self, in_transaction: bool):
        self._in_transaction = in_transaction
        self.commit_calls = 0

    def in_transaction(self) -> bool:
        return self._in_transaction

    async def commit(self) -> None:
        self.commit_calls += 1
        self._in_transaction = False


class TestAttachSopAction(unittest.TestCase):
    def test_raises_without_preceding_create_alert(self):
        context = {"event": {"type": "access.denied"}}
        with self.assertRaises(ValueError):
            _run(attach_sop(params=SOP, context=context, db=FakeDb(in_transaction=False)))

    def test_raises_when_last_alert_has_no_id(self):
        context = {"_last_alert": {"status": "NEW"}}
        with self.assertRaises(ValueError):
            _run(attach_sop(params=SOP, context=context, db=FakeDb(in_transaction=False)))

    def test_acknowledges_new_alert_then_launches(self):
        context = {"_last_alert": {"id": "alert-123", "status": "NEW"}}
        db = FakeDb(in_transaction=False)
        with patch(
            "app.modules.rule_engine.actions.attach_sop.acknowledge_alert", new=AsyncMock(return_value=None)
        ) as mock_ack, patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop",
            new=AsyncMock(return_value={"id": "sop-1", "sop_code": "SOP_ALERT_RESPONSE"}),
        ) as mock_launch:
            result = _run(attach_sop(params=SOP, context=context, db=db))

        mock_ack.assert_called_once_with(db, "alert-123", user_id=None)
        mock_launch.assert_called_once_with(db, "alert-123", user_id=None)
        self.assertEqual(result["status"], "launched")
        self.assertEqual(result["sop_id"], "sop-1")

    def test_does_not_reacknowledge_already_acknowledged_alert(self):
        context = {"_last_alert": {"id": "alert-456", "status": "ACKNOWLEDGED"}}
        db = FakeDb(in_transaction=False)
        with patch(
            "app.modules.rule_engine.actions.attach_sop.acknowledge_alert", new=AsyncMock()
        ) as mock_ack, patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop",
            new=AsyncMock(return_value={"id": "sop-2", "sop_code": "SOP_ALERT_RESPONSE"}),
        ) as mock_launch:
            result = _run(attach_sop(params=SOP, context=context, db=db))

        mock_ack.assert_not_called()
        mock_launch.assert_called_once_with(db, "alert-456", user_id=None)
        self.assertEqual(result["sop_id"], "sop-2")

    def test_commits_a_pending_autobegun_transaction_before_acknowledging(self):
        """Reproduces the real bug found during Phase 5 E2E testing: a
        preceding create_alert action commits, then a re-read autobegins a
        new transaction on the shared session — acknowledge_alert's own
        `async with db.begin():` would collide with that unless attach_sop
        closes it out first."""
        context = {"_last_alert": {"id": "alert-789", "status": "NEW"}}
        db = FakeDb(in_transaction=True)
        with patch(
            "app.modules.rule_engine.actions.attach_sop.acknowledge_alert", new=AsyncMock()
        ), patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop",
            new=AsyncMock(return_value={"id": "sop-3", "sop_code": "SOP_ALERT_RESPONSE"}),
        ):
            _run(attach_sop(params=SOP, context=context, db=db))

        self.assertEqual(db.commit_calls, 1)
        self.assertFalse(db.in_transaction())

    def test_rejects_unknown_sop_before_touching_the_alert(self):
        context = {"_last_alert": {"id": "alert-1", "status": "NEW"}}
        with patch(
            "app.modules.rule_engine.actions.attach_sop.acknowledge_alert", new=AsyncMock()
        ) as mock_ack, patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop", new=AsyncMock()
        ) as mock_launch:
            with self.assertRaises(ValueError) as cm:
                _run(attach_sop(params={"sop_code": "NOPE"}, context=context, db=FakeDb(False)))
        self.assertIn("Unknown SOP 'NOPE'", str(cm.exception))
        mock_ack.assert_not_called()
        mock_launch.assert_not_called()

    def test_missing_sop_code_is_rejected(self):
        with self.assertRaises(ValueError):
            _run(attach_sop(params={}, context={"_last_alert": {"id": "a"}}, db=FakeDb(False)))

    def test_fails_if_workflow_launches_a_different_sop_than_requested(self):
        context = {"_last_alert": {"id": "alert-1", "status": "ACKNOWLEDGED"}}
        with patch(
            "app.modules.rule_engine.actions.attach_sop.launch_sop",
            new=AsyncMock(return_value={"id": "s", "sop_code": "SOMETHING_ELSE"}),
        ):
            with self.assertRaises(ValueError):
                _run(attach_sop(params=SOP, context=context, db=FakeDb(False)))


if __name__ == "__main__":
    unittest.main()
