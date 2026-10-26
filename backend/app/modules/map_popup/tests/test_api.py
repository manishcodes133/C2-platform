"""HTTP-level checks: auth, token issuance safeguards, MediaMTX auth hook."""

import unittest
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app.core.security import create_access_token
from app.database import get_db
from app.modules.map_popup.api import router as popup_router_module
from app.modules.map_popup.services.location import ResolvedLocation
from app.modules.map_popup.services.nearest import CameraCandidate, RankedCamera
from app.modules.map_popup.services.stream_token import camera_path, issue_stream_token

CAM_NEAR = str(uuid.uuid4())
CAM_OTHER = str(uuid.uuid4())
ALERT = str(uuid.uuid4())
LOC = ResolvedLocation(12.9, 77.6, None, None, "alert")


def _ranked():
    return [RankedCamera(CameraCandidate(id=CAM_NEAR, name="near", status="online", lat=12.9, lon=77.6), "distance", 12.3)]


def _alert(open_=True):
    return {"source": "alert", "id": ALERT, "open": open_, "lat": 12.9, "lon": 77.6, "asset_id": None, "other": None}


def _auth(role="OPERATOR"):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(uuid.uuid4()), "role": role})}


class ApiTestBase(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(popup_router_module.cameras_router)
        app.include_router(popup_router_module.popup_router)
        app.dependency_overrides[get_db] = lambda: MagicMock()
        self.client = TestClient(app)

        stream = MagicMock()
        stream.get_stream = AsyncMock(return_value={
            "whep_url": "http://mtx:8889/camera_x/whep", "hls_url": "http://mtx:8888/camera_x/index.m3u8",
        })
        self.patches = [
            patch.object(popup_router_module, "load_alert", AsyncMock(return_value=_alert())),
            patch.object(popup_router_module, "alert_nearest_cameras", AsyncMock(return_value=(LOC, _ranked()))),
            patch.object(popup_router_module, "find_nearest_cameras", AsyncMock(return_value=_ranked())),
            patch.object(popup_router_module, "list_unacknowledged_popups",
                         AsyncMock(return_value={"alerts": [], "limits": {}})),
            patch.object(popup_router_module, "get_stream_service", lambda: stream),
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)

    def mock(self, name):
        return next(p for p in self.patches if p.attribute == name).new


class TestAuth(ApiTestBase):
    def test_unauthenticated_rejected(self):
        self.assertEqual(self.client.get("/api/cameras/nearest?lat=1&lon=1").status_code, 401)
        self.assertEqual(self.client.post("/api/cameras/stream-token", json={"camera_id": CAM_NEAR, "alert_id": ALERT}).status_code, 401)
        self.assertEqual(self.client.get("/api/map-popup/alerts/unacknowledged").status_code, 401)

    def test_invalid_token_rejected(self):
        bad = {"Authorization": "Bearer garbage.token.value"}
        self.assertEqual(self.client.get("/api/cameras/nearest?lat=1&lon=1", headers=bad).status_code, 401)
        self.assertEqual(self.client.post("/api/cameras/stream-token", json={"camera_id": CAM_NEAR, "alert_id": ALERT}, headers=bad).status_code, 401)
        self.assertEqual(self.client.get("/api/map-popup/alerts/unacknowledged", headers=bad).status_code, 401)

    def test_stream_token_is_not_accepted_as_login(self):
        token, _ = issue_stream_token(camera_id=CAM_NEAR, alert_id=ALERT, user_id="u")
        r = self.client.get("/api/cameras/nearest?lat=1&lon=1", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(r.status_code, 401)

    def test_operator_allowed(self):
        h = _auth("OPERATOR")
        self.assertEqual(self.client.get("/api/cameras/nearest?lat=12.9&lon=77.6", headers=h).status_code, 200)
        self.assertEqual(self.client.get("/api/map-popup/alerts/unacknowledged", headers=h).status_code, 200)
        r = self.client.post("/api/cameras/stream-token", json={"camera_id": CAM_NEAR, "alert_id": ALERT}, headers=h)
        self.assertEqual(r.status_code, 200)


class TestNearestEndpoint(ApiTestBase):
    def test_shape(self):
        body = self.client.get("/api/cameras/nearest?lat=12.9&lon=77.6", headers=_auth()).json()
        self.assertFalse(body["location_unknown"])
        self.assertEqual(body["cameras"][0]["camera_id"], CAM_NEAR)
        self.assertEqual(body["cameras"][0]["distance_m"], 12.3)
        self.assertEqual(body["cameras"][0]["status"], "online")

    def test_empty_when_no_camera(self):
        self.mock("find_nearest_cameras").return_value = []
        body = self.client.get("/api/cameras/nearest?lat=1&lon=1", headers=_auth()).json()
        self.assertEqual(body["cameras"], [])

    def test_requires_a_location(self):
        self.assertEqual(self.client.get("/api/cameras/nearest", headers=_auth()).status_code, 422)
        self.assertEqual(self.client.get("/api/cameras/nearest?lat=1", headers=_auth()).status_code, 422)

    def test_unknown_alert_location_flagged(self):
        self.mock("alert_nearest_cameras").return_value = (ResolvedLocation(), [])
        body = self.client.get(f"/api/cameras/nearest?alert_id={ALERT}", headers=_auth()).json()
        self.assertTrue(body["location_unknown"])
        self.assertEqual(body["cameras"], [])


class TestStreamToken(ApiTestBase):
    def issue(self, camera_id=CAM_NEAR, alert_id=ALERT):
        return self.client.post("/api/cameras/stream-token", json={"camera_id": camera_id, "alert_id": alert_id}, headers=_auth())

    def test_token_issued_for_nearest_camera_without_permanent_urls(self):
        r = self.issue()
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["camera_id"], CAM_NEAR)
        self.assertEqual(body["alert_id"], ALERT)
        self.assertTrue(body["whep_url"].endswith("?token=" + body["token"]))
        self.assertTrue(body["hls_url"].endswith("?token=" + body["token"]))
        self.assertNotIn("rtsp", r.text.lower())
        self.assertLessEqual(body["expires_in"], 600)

    def test_arbitrary_camera_id_rejected(self):
        r = self.issue(camera_id=CAM_OTHER)
        self.assertEqual(r.status_code, 403)
        self.assertNotIn("token", r.json())

    def test_unknown_alert_rejected(self):
        self.mock("load_alert").return_value = None
        self.assertEqual(self.issue().status_code, 404)

    def test_acknowledged_alert_cannot_get_token(self):
        self.mock("load_alert").return_value = _alert(open_=False)
        self.assertEqual(self.issue().status_code, 409)

    def test_refresh_issues_a_new_token_while_open(self):
        first, second = self.issue().json(), self.issue().json()
        self.assertEqual(first["camera_id"], second["camera_id"])
        self.assertGreaterEqual(second["expires_at"], first["expires_at"])


class TestStreamAuthHook(ApiTestBase):
    def hook(self, **kw):
        return self.client.post("/api/cameras/stream-auth", json={"action": "read", **kw})

    def test_valid_token_for_matching_path_allowed(self):
        token, _ = issue_stream_token(camera_id=CAM_NEAR, alert_id=ALERT, user_id="u")
        self.assertEqual(self.hook(query=f"token={token}", path=camera_path(CAM_NEAR)).status_code, 200)

    def test_token_for_other_camera_path_rejected(self):
        token, _ = issue_stream_token(camera_id=CAM_NEAR, alert_id=ALERT, user_id="u")
        self.assertEqual(self.hook(query=f"token={token}", path=camera_path(CAM_OTHER)).status_code, 401)

    def test_missing_or_bad_token_rejected(self):
        self.assertEqual(self.hook(path=camera_path(CAM_NEAR)).status_code, 401)
        self.assertEqual(self.hook(query="token=bad", path=camera_path(CAM_NEAR)).status_code, 401)

    def test_expired_token_rejected(self):
        from datetime import datetime, timedelta, timezone
        token, _ = issue_stream_token(camera_id=CAM_NEAR, alert_id=ALERT, user_id="u", ttl_seconds=30,
                                      now=datetime.now(timezone.utc) - timedelta(minutes=5))
        self.assertEqual(self.hook(token=token, path=camera_path(CAM_NEAR)).status_code, 401)

    def test_publish_action_never_allowed_by_token(self):
        token, _ = issue_stream_token(camera_id=CAM_NEAR, alert_id=ALERT, user_id="u")
        r = self.client.post("/api/cameras/stream-auth", json={"action": "publish", "token": token, "path": camera_path(CAM_NEAR)})
        self.assertEqual(r.status_code, 401)


if __name__ == "__main__":
    unittest.main()
