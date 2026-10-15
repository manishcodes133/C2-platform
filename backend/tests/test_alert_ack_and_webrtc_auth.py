"""Auth on POST /alerts/{id}/ack and POST /api/vms/cameras/{id}/stream/webrtc.

Run from backend/:  python -m unittest tests.test_alert_ack_and_webrtc_auth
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
from app.routers import alerts_router
from app.services import alert_service

ALERT_ID = str(uuid.uuid4())


def _auth_for(user_id: uuid.UUID, role: str = "OPERATOR") -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


class FakeDb:
    """Just enough AsyncSession for acknowledge_alert: begin() + execute()."""

    def __init__(self, alert):
        self.alert = alert

    @asynccontextmanager
    async def begin(self):
        yield

    async def execute(self, stmt):
        return SimpleNamespace(scalar_one_or_none=lambda: self.alert)


class TestAckAuth(unittest.TestCase):
    def setUp(self):
        self.alert = SimpleNamespace(
            id=ALERT_ID, status="NEW", alert_type="OTHER", other=None, acknowledged_by=None, acknowledged_at=None
        )
        app = FastAPI()
        app.include_router(alerts_router.router)
        app.dependency_overrides[alerts_router.get_db] = lambda: FakeDb(self.alert)
        self.client = TestClient(app)

        self.broadcast = AsyncMock()
        patches = [
            patch.object(alert_service, "get_alert_by_id", AsyncMock(side_effect=lambda db, aid: {"id": aid, "status": self.alert.status})),
            patch.object(alert_service.manager, "broadcast", self.broadcast),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def test_unauthenticated_ack_is_401_and_changes_nothing(self):
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", json={"user_id": str(uuid.uuid4())})
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.alert.status, "NEW")
        self.assertIsNone(self.alert.acknowledged_by)
        self.broadcast.assert_not_awaited()

    def test_invalid_token_is_401(self):
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", headers={"Authorization": "Bearer bad.token.value"})
        self.assertEqual(r.status_code, 401)

    def test_authenticated_ack_records_the_real_user_and_broadcasts(self):
        me = uuid.uuid4()
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", json={"user_id": str(me)}, headers=_auth_for(me))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.alert.status, "ACKNOWLEDGED")
        self.assertEqual(self.alert.acknowledged_by, me)
        self.broadcast.assert_awaited_once()
        self.assertEqual(self.broadcast.await_args.args[0]["event"], "alert_acknowledged")

    def test_body_user_id_cannot_spoof_another_user(self):
        me, victim = uuid.uuid4(), uuid.uuid4()
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", json={"user_id": str(victim)}, headers=_auth_for(me))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.alert.acknowledged_by, me)
        self.assertNotEqual(self.alert.acknowledged_by, victim)

    def test_body_is_optional(self):
        me = uuid.uuid4()
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", headers=_auth_for(me))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.alert.acknowledged_by, me)

    def test_any_logged_in_role_may_ack(self):
        for role in ("OPERATOR", "ADMIN", "VIEWER"):
            self.alert.status = "NEW"
            uid = uuid.uuid4()
            r = self.client.post(f"/alerts/{ALERT_ID}/ack", headers=_auth_for(uid, role))
            self.assertEqual(r.status_code, 200, role)
            self.assertEqual(self.alert.acknowledged_by, uid)

    def test_double_ack_is_400_and_keeps_first_acker(self):
        first, second = uuid.uuid4(), uuid.uuid4()
        self.assertEqual(self.client.post(f"/alerts/{ALERT_ID}/ack", headers=_auth_for(first)).status_code, 200)
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", headers=_auth_for(second))
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()["detail"], "Only NEW alerts can be acknowledged")
        self.assertEqual(self.alert.acknowledged_by, first)
        self.assertEqual(self.broadcast.await_count, 1)

    def test_unknown_alert_is_404(self):
        self.alert = None
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", headers=_auth_for(uuid.uuid4()))
        self.assertEqual(r.status_code, 404)


class TestWebRtcSessionAuth(unittest.TestCase):
    CAMERA_ID = str(uuid.uuid4())

    def setUp(self):
        app = FastAPI()
        app.include_router(vms_router_module.router)
        cameras = MagicMock()
        cameras.get_camera = AsyncMock(return_value=SimpleNamespace(is_selected=True))
        app.dependency_overrides[vms_router_module.get_camera_service_dep] = lambda: cameras
        stream = MagicMock()
        stream.create_webrtc_session = AsyncMock(return_value={"session_id": "s1", "whep_url": "http://mtx/x/whep"})
        p = patch.object(vms_router_module, "get_stream_service", lambda: stream)
        p.start()
        self.addCleanup(p.stop)
        self.stream = stream
        self.client = TestClient(app)
        self.url = f"/api/vms/cameras/{self.CAMERA_ID}/stream/webrtc"

    def test_unauthenticated_rejected(self):
        self.assertEqual(self.client.post(self.url).status_code, 401)
        self.stream.create_webrtc_session.assert_not_awaited()

    def test_invalid_token_rejected(self):
        r = self.client.post(self.url, headers={"Authorization": "Bearer bad.token.value"})
        self.assertEqual(r.status_code, 401)

    def test_authenticated_works_via_bearer(self):
        r = self.client.post(self.url, headers=_auth_for(uuid.uuid4()))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["session_id"], "s1")

    def test_authenticated_works_via_cookie(self):
        from app.config import settings

        token = _auth_for(uuid.uuid4())["Authorization"].split(" ", 1)[1]
        self.client.cookies.set(settings.ACCESS_TOKEN_COOKIE_NAME, token)
        self.assertEqual(self.client.post(self.url).status_code, 200)


if __name__ == "__main__":
    unittest.main()
