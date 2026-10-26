"""Verifies the try/except wrapping at the actual ingestion hook points
(access_control's _push_alerts / _demote_stale_doors) — a rule engine
failure, or a legacy alert-push failure, must never propagate out and break
the sync cycle (CLAUDE.md Phase 3 step 2).
"""

import asyncio
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

# Full model registry — see test_walker.py.
import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401

from app.modules.access_control.models.door import AccessDoor
from app.modules.access_control.models.event import AccessEvent, RESULT_DENIED, SOURCE_FACECHK
from app.modules.access_control.services.sync_service import SyncService
from app.services.alert_service import create_module_alert


def _run(coro):
    return asyncio.run(coro)


def _access_event():
    return AccessEvent(
        id=uuid.uuid4(),
        source=SOURCE_FACECHK,
        result=RESULT_DENIED,
        occurred_at=datetime.now(timezone.utc),
        door_id=None,
    )


def _door(online=True, stale=True):
    return AccessDoor(
        id=uuid.uuid4(),
        code="ac-test",
        name="Test Door",
        online=online,
        last_seen_at=(datetime.now(timezone.utc) - timedelta(hours=1)) if stale else datetime.now(timezone.utc),
    )


class TestPushAlertsHookWrapper(unittest.TestCase):
    def test_rule_engine_exception_does_not_propagate(self):
        service = SyncService(session=None)
        event = _access_event()

        with patch("app.modules.access_control.services.alert_bridge.push_access_event_alert", new=AsyncMock(return_value=None)), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(side_effect=RuntimeError("engine exploded"))):
            try:
                _run(service._push_alerts([event]))
            except Exception as exc:  # pragma: no cover
                self.fail(f"_push_alerts propagated a rule-engine exception: {exc}")

    def test_alert_push_exception_does_not_prevent_rule_engine_dispatch(self):
        service = SyncService(session=None)
        event = _access_event()

        with patch(
            "app.modules.access_control.services.alert_bridge.push_access_event_alert",
            new=AsyncMock(side_effect=RuntimeError("alert push exploded")),
        ), patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(service._push_alerts([event]))
            mock_handle.assert_called_once()

    def test_both_failing_still_does_not_propagate(self):
        service = SyncService(session=None)
        event = _access_event()

        with patch(
            "app.modules.access_control.services.alert_bridge.push_access_event_alert",
            new=AsyncMock(side_effect=RuntimeError("alert push exploded")),
        ), patch(
            "app.modules.rule_engine.engine.dispatcher.handle_event",
            new=AsyncMock(side_effect=RuntimeError("engine exploded")),
        ):
            try:
                _run(service._push_alerts([event]))
            except Exception as exc:  # pragma: no cover
                self.fail(f"_push_alerts propagated with both dependencies failing: {exc}")


class TestDeviceOfflineHookWrapper(unittest.TestCase):
    def test_rule_engine_exception_does_not_propagate(self):
        service = SyncService(session=None)
        door = _door(online=True, stale=True)

        with patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(side_effect=RuntimeError("boom"))):
            try:
                _run(service._demote_stale_doors([door]))
            except Exception as exc:  # pragma: no cover
                self.fail(f"_demote_stale_doors propagated: {exc}")
        # The door still gets demoted even though the dispatch failed.
        self.assertFalse(door.online)

    def test_only_fires_on_online_to_offline_transition(self):
        service = SyncService(session=None)
        already_offline = _door(online=False, stale=True)

        with patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(service._demote_stale_doors([already_offline]))
            mock_handle.assert_not_called()

    def test_fires_exactly_once_for_a_fresh_transition(self):
        service = SyncService(session=None)
        door = _door(online=True, stale=True)

        with patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(service._demote_stale_doors([door]))
            mock_handle.assert_called_once()

    def test_not_fired_when_door_is_not_stale(self):
        service = SyncService(session=None)
        fresh_door = _door(online=True, stale=False)

        with patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(service._demote_stale_doors([fresh_door]))
            mock_handle.assert_not_called()
        self.assertTrue(fresh_door.online)


def _mock_db():
    db = MagicMock()
    db.add = MagicMock()
    db.commit = AsyncMock(return_value=None)
    db.refresh = AsyncMock(return_value=None)
    return db


class TestAlertCreatedHookWrapper(unittest.TestCase):
    """create_module_alert's alert.created emission (Phase 5B) — must never
    raise, never block, and respect the kill switch / exclusion rules, no
    matter what the rule engine does.
    """

    def setUp(self):
        patcher = patch(
            "app.services.alert_service.get_alert_by_id",
            new=AsyncMock(
                return_value={
                    "id": str(uuid.uuid4()),
                    "asset_id": None,
                    "alert_name": "PIDS Alarm",
                    "alert_type": "PIDS",
                    "severity": "HIGH",
                    "status": "NEW",
                    "description": "Fence breach detected",
                    "latitude": None,
                    "longitude": None,
                    "other": None,
                }
            ),
        )
        self.mock_get_alert_by_id = patcher.start()
        self.addCleanup(patcher.stop)

        broadcast_patcher = patch("app.services.alert_service.manager.broadcast", new=AsyncMock(return_value=None))
        broadcast_patcher.start()
        self.addCleanup(broadcast_patcher.stop)

    def test_emits_for_a_plain_module_alert_when_engine_enabled(self):
        with patch("app.modules.rule_engine.config.settings.enabled", True), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            result = _run(create_module_alert(db=_mock_db(), alert_name="PIDS Alarm", alert_type="PIDS", severity="HIGH"))
            mock_handle.assert_called_once()
            self.assertEqual(mock_handle.call_args.args[0].type, "alert.created")
            self.assertIsNotNone(result)

    def test_does_not_emit_when_kill_switch_is_off(self):
        with patch("app.modules.rule_engine.config.settings.enabled", False), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(create_module_alert(db=_mock_db(), alert_name="PIDS Alarm", alert_type="PIDS", severity="HIGH"))
            mock_handle.assert_not_called()

    def test_does_not_emit_for_an_excluded_alert_type(self):
        self.mock_get_alert_by_id.return_value = {
            **self.mock_get_alert_by_id.return_value,
            "alert_type": "ACCESS_CONTROL",
        }
        with patch("app.modules.rule_engine.config.settings.enabled", True), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(create_module_alert(db=_mock_db(), alert_name="Access Control Alert", alert_type="ACCESS_CONTROL", severity="HIGH"))
            mock_handle.assert_not_called()

    def test_does_not_emit_for_a_rule_created_alert(self):
        with patch("app.modules.rule_engine.config.settings.enabled", True), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(return_value=None)) as mock_handle:
            _run(create_module_alert(
                db=_mock_db(), alert_name="Rule alert", alert_type="RULE_ENGINE", severity="HIGH",
                other={"source": "rule_engine", "origin_rule_id": str(uuid.uuid4())},
            ))
            mock_handle.assert_not_called()

    def test_hook_exception_does_not_break_alert_creation(self):
        with patch("app.modules.rule_engine.config.settings.enabled", True), \
             patch("app.modules.rule_engine.engine.dispatcher.handle_event", new=AsyncMock(side_effect=RuntimeError("engine exploded"))):
            try:
                result = _run(create_module_alert(db=_mock_db(), alert_name="PIDS Alarm", alert_type="PIDS", severity="HIGH"))
            except Exception as exc:  # pragma: no cover
                self.fail(f"create_module_alert propagated a rule-engine exception: {exc}")
            self.assertIsNotNone(result)

    def test_normalizer_exception_does_not_break_alert_creation(self):
        with patch("app.modules.rule_engine.config.settings.enabled", True), \
             patch(
                 "app.modules.rule_engine.engine.normalizers.normalize_alert_created_event",
                 side_effect=RuntimeError("normalizer bug"),
             ):
            try:
                result = _run(create_module_alert(db=_mock_db(), alert_name="PIDS Alarm", alert_type="PIDS", severity="HIGH"))
            except Exception as exc:  # pragma: no cover
                self.fail(f"create_module_alert propagated a normalizer exception: {exc}")
            self.assertIsNotNone(result)


if __name__ == "__main__":
    unittest.main()
