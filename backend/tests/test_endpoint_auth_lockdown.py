"""Authentication on alert clear/progress, SOP launch/step actions and the VMS
live-stream / event-acknowledge / streams-health endpoints.

Run from backend/:  python -m unittest tests.test_endpoint_auth_lockdown
"""

import unittest
import uuid
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app.core.security import create_access_token
from app.modules.vms.api import router as vms_router_module
from app.routers import alerts_router, sop_router
from app.services import alert_service

ALERT_ID = str(uuid.uuid4())
STEP_ID = str(uuid.uuid4())
CAMERA_ID = str(uuid.uuid4())
EVENT_ID = str(uuid.uuid4())


def _auth_for(user_id: uuid.UUID, role: str = "OPERATOR") -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


class FakeDb:
    def __init__(self, alert):
        self.alert = alert

    @asynccontextmanager
    async def begin(self):
        yield

    async def execute(self, stmt):
        return SimpleNamespace(scalar_one_or_none=lambda: self.alert)


class TestAlertClearProgress(unittest.TestCase):
    def setUp(self):
        self.alert = SimpleNamespace(id=ALERT_ID, status="ACKNOWLEDGED")
        app = FastAPI()
        app.include_router(alerts_router.router)
        app.dependency_overrides[alerts_router.get_db] = lambda: FakeDb(self.alert)
        self.client = TestClient(app)
        self.broadcast = AsyncMock()
        for p in (
            patch.object(alert_service, "get_alert_by_id", AsyncMock(side_effect=lambda db, aid: {"id": aid, "status": self.alert.status})),
            patch.object(alert_service.manager, "broadcast", self.broadcast),
        ):
            p.start()
            self.addCleanup(p.stop)

    def test_unauthenticated_clear_and_progress_return_401(self):
        for action in ("clear", "progress"):
            r = self.client.post(f"/alerts/{ALERT_ID}/{action}")
            self.assertEqual(r.status_code, 401, action)
        self.assertEqual(self.alert.status, "ACKNOWLEDGED")  # untouched
        self.broadcast.assert_not_awaited()

    def test_invalid_token_returns_401(self):
        r = self.client.post(f"/alerts/{ALERT_ID}/clear", headers={"Authorization": "Bearer nope"})
        self.assertEqual(r.status_code, 401)

    def test_progress_then_clear_work_for_any_role_and_keep_ws_messages(self):
        for role in ("OPERATOR", "VIEWER", "ADMIN"):
            self.alert.status = "ACKNOWLEDGED"
            self.broadcast.reset_mock()
            h = _auth_for(uuid.uuid4(), role)
            r = self.client.post(f"/alerts/{ALERT_ID}/progress", headers=h)
            self.assertEqual(r.status_code, 200, role)
            self.assertEqual(self.alert.status, "IN_PROGRESS")
            self.assertEqual(self.broadcast.await_args.args[0]["event"], "alert_in_progress")
            r = self.client.post(f"/alerts/{ALERT_ID}/clear", headers=h)
            self.assertEqual(r.status_code, 200, role)
            self.assertEqual(self.alert.status, "RESOLVED")
            self.assertEqual(self.broadcast.await_args.args[0], {"event": "alert_cleared", "alert": {"id": ALERT_ID, "status": "RESOLVED"}})

    def test_state_rules_unchanged(self):
        h = _auth_for(uuid.uuid4())
        self.alert.status = "ACKNOWLEDGED"
        r = self.client.post(f"/alerts/{ALERT_ID}/clear", headers=h)  # not IN_PROGRESS yet
        self.assertEqual((r.status_code, r.json()["detail"]), (400, "Only IN_PROGRESS alerts can be resolved"))
        self.alert.status = "NEW"
        r = self.client.post(f"/alerts/{ALERT_ID}/progress", headers=h)
        self.assertEqual((r.status_code, r.json()["detail"]), (400, "Only ACKNOWLEDGED alerts can be moved to IN_PROGRESS"))
        self.alert = None
        self.assertEqual(self.client.post(f"/alerts/{ALERT_ID}/clear", headers=h).status_code, 404)


class TestSop(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(sop_router.router)
        app.dependency_overrides[sop_router.get_db] = lambda: object()
        self.client = TestClient(app)
        self.launch = AsyncMock(return_value={"id": "sop1"})
        self.complete = AsyncMock(return_value={"id": "sop1", "status": "IN_PROGRESS"})
        self.note = AsyncMock(return_value={"step_id": STEP_ID, "note": "n"})
        for name, mock in (("launch_sop", self.launch), ("complete_sop_step", self.complete), ("add_sop_step_note", self.note)):
            p = patch.object(sop_router, name, mock)
            p.start()
            self.addCleanup(p.stop)

    def test_unauthenticated_requests_return_401(self):
        calls = [
            self.client.post(f"/sop/alert/{ALERT_ID}/launch", json={"user_id": str(uuid.uuid4())}),
            self.client.post(f"/sop/steps/{STEP_ID}/complete", json={}),
            self.client.post(f"/sop/steps/{STEP_ID}/note", json={"note": "x"}),
        ]
        self.assertEqual([c.status_code for c in calls], [401, 401, 401])
        self.launch.assert_not_awaited()
        self.complete.assert_not_awaited()
        self.note.assert_not_awaited()

    def test_authenticated_launch_uses_session_user_with_or_without_body(self):
        me = uuid.uuid4()
        self.assertEqual(self.client.post(f"/sop/alert/{ALERT_ID}/launch", headers=_auth_for(me)).status_code, 200)
        self.assertEqual(self.launch.await_args.args[2], me)
        self.assertEqual(
            self.client.post(f"/sop/alert/{ALERT_ID}/launch", json={}, headers=_auth_for(me)).status_code, 200
        )

    def test_spoofed_body_user_id_is_ignored_and_logged(self):
        me, victim = uuid.uuid4(), uuid.uuid4()
        with self.assertLogs(sop_router.logger, level="WARNING") as logs:
            r = self.client.post(f"/sop/alert/{ALERT_ID}/launch", json={"user_id": str(victim)}, headers=_auth_for(me))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.launch.await_args.args[2], me)  # launched_by / assigned_to = session user
        self.assertTrue(any(str(victim) in m and "ignored" in m for m in logs.output))

    def test_matching_body_user_id_is_not_logged_as_spoof(self):
        me = uuid.uuid4()
        with self.assertNoLogs(sop_router.logger, level="WARNING"):
            self.client.post(f"/sop/alert/{ALERT_ID}/launch", json={"user_id": str(me)}, headers=_auth_for(me))

    def test_step_actions_work_when_authenticated_and_pass_the_same_arguments(self):
        h = _auth_for(uuid.uuid4(), "VIEWER")
        r = self.client.post(f"/sop/steps/{STEP_ID}/complete", json={"note": "done"}, headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.complete.await_args.args[1:], (STEP_ID, "done"))
        r = self.client.post(f"/sop/steps/{STEP_ID}/note", json={"note": "hello"}, headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.note.await_args.args[1:], (STEP_ID, "hello"))

    def test_launch_request_schema_still_validates_a_supplied_user_id(self):
        r = self.client.post(f"/sop/alert/{ALERT_ID}/launch", json={"user_id": "not-a-uuid"}, headers=_auth_for(uuid.uuid4()))
        self.assertEqual(r.status_code, 422)


class TestVms(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(vms_router_module.router)
        self.service = MagicMock()
        self.service.get_live_stream = AsyncMock(return_value={"session_id": "s1"})
        self.service.acknowledge_event = AsyncMock(return_value={"id": EVENT_ID, "acknowledged": True})
        cameras = MagicMock()
        cameras.get_camera = AsyncMock(return_value=SimpleNamespace(is_selected=True))
        app.dependency_overrides[vms_router_module.get_vms_service_dep] = lambda: self.service
        app.dependency_overrides[vms_router_module.get_camera_service_dep] = lambda: cameras
        self.stream = MagicMock()
        self.stream.get_all_stream_health = AsyncMock(return_value={"streams": []})
        p = patch.object(vms_router_module, "get_stream_service", lambda: self.stream)
        p.start()
        self.addCleanup(p.stop)
        self.client = TestClient(app)

    def test_unauthenticated_requests_return_401(self):
        calls = [
            self.client.post(f"/api/vms/cameras/{CAMERA_ID}/live"),
            self.client.get("/api/vms/streams/health"),
            self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge"),
            self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge", params={"user_id": str(uuid.uuid4())}),
        ]
        self.assertEqual([c.status_code for c in calls], [401] * 4)
        self.service.get_live_stream.assert_not_awaited()
        self.service.acknowledge_event.assert_not_awaited()
        self.stream.get_all_stream_health.assert_not_awaited()

    def test_live_and_health_work_when_authenticated_via_bearer_or_cookie(self):
        h = _auth_for(uuid.uuid4())
        r = self.client.post(f"/api/vms/cameras/{CAMERA_ID}/live", headers=h)
        self.assertEqual((r.status_code, r.json()), (200, {"session_id": "s1"}))
        self.assertEqual(self.client.get("/api/vms/streams/health", headers=h).json(), {"streams": []})

        from app.config import settings

        self.client.cookies.set(settings.ACCESS_TOKEN_COOKIE_NAME, h["Authorization"].split(" ", 1)[1])
        self.assertEqual(self.client.post(f"/api/vms/cameras/{CAMERA_ID}/live").status_code, 200)

    def test_live_still_404s_for_unmanaged_camera(self):
        app = self.client.app
        none_cameras = MagicMock()
        none_cameras.get_camera = AsyncMock(return_value=None)
        app.dependency_overrides[vms_router_module.get_camera_service_dep] = lambda: none_cameras
        r = self.client.post(f"/api/vms/cameras/{CAMERA_ID}/live", headers=_auth_for(uuid.uuid4()))
        self.assertEqual(r.status_code, 404)

    def test_ack_uses_session_user_regardless_of_query(self):
        me, victim = uuid.uuid4(), uuid.uuid4()
        h = _auth_for(me)
        self.assertEqual(self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge", headers=h).status_code, 200)
        self.assertEqual(self.service.acknowledge_event.await_args.args, (EVENT_ID, str(me)))

        with self.assertLogs(vms_router_module.logger, level="WARNING") as logs:
            r = self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge", params={"user_id": str(victim)}, headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.service.acknowledge_event.await_args.args, (EVENT_ID, str(me)))  # spoof ignored
        self.assertTrue(any(str(victim) in m for m in logs.output))

    def test_legacy_default_system_and_matching_ids_are_not_logged_as_spoofing(self):
        me = uuid.uuid4()
        with self.assertNoLogs(vms_router_module.logger, level="WARNING"):
            for uid in ("system", str(me)):
                r = self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge", params={"user_id": uid}, headers=_auth_for(me))
                self.assertEqual(r.status_code, 200)

    def test_ack_not_found_is_still_404(self):
        self.service.acknowledge_event = AsyncMock(return_value={"error": "Event not found"})
        r = self.client.post(f"/api/vms/events/{EVENT_ID}/acknowledge", headers=_auth_for(uuid.uuid4()))
        self.assertEqual((r.status_code, r.json()["detail"]), (404, "Event not found"))


if __name__ == "__main__":
    unittest.main()
