"""Native camera service + API integration tests.

Real PostgreSQL (native_camera_test), fake MediaMTX, mocked RTSP probe and
mocked ONVIF transport. These prove registration, persistence, rollback,
duplicate handling and secrecy; they do NOT prove a physical camera streams.

Run in its own process:
    python -m unittest tests.test_native_camera_service -v
"""

from __future__ import annotations

import asyncio
import json
import logging
import sys
import unittest
import uuid
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_camera_support import (  # noqa: E402  (must precede app imports)
    NATIVE_INDEX, RAW_URL, SKIP_REASON, FakeMediaMTX, async_engine, install_fake_mediamtx,
    rebuild_schema, sync_engine, uninstall_fake_mediamtx,
)
import test_native_camera_units as units  # noqa: E402

SECRET = "S3cr3t-Pa55!"
ALLOWED = ["10.20.0.0/16"]
SVC = "app.modules.vms.services.native_camera_service"


class _LogCapture(logging.Handler):
    def __init__(self):
        super().__init__(level=logging.DEBUG)
        self.messages: list[str] = []

    def emit(self, record):
        try:
            self.messages.append(record.getMessage())
        except Exception:  # noqa: BLE001
            self.messages.append(str(record.msg))


def ok_probe(**overrides):
    from app.modules.vms.services.rtsp_probe import ProbeResult
    values = dict(ok=True, code="ok", message="ok", status_code=200, has_video=True,
                  has_audio=False, video_codec="H264")
    values.update(overrides)
    return ProbeResult(**values)


def failed_probe(code):
    from app.modules.vms.services.rtsp_probe import ProbeResult
    return ProbeResult(ok=False, code=code, message=f"failed: {code}")


@unittest.skipUnless(RAW_URL, SKIP_REASON)
class NativeCameraTestBase(unittest.IsolatedAsyncioTestCase):
    MIGRATED = True

    async def asyncSetUp(self):
        from sqlalchemy.ext.asyncio import async_sessionmaker
        from app.config import settings
        from app.database import AsyncSessionLocal
        from app.modules.vms.services.native_camera_service import reset_schema_cache

        self.sync = sync_engine()
        rebuild_schema(self.sync, migrated=self.MIGRATED)
        reset_schema_cache()
        self.engine = async_engine()
        kw = {k: v for k, v in AsyncSessionLocal.kw.items() if k != "bind"}
        self.Session = async_sessionmaker(self.engine, **kw)
        self.fake = FakeMediaMTX()
        self.manager = install_fake_mediamtx(self.fake)

        self.probe = AsyncMock(return_value=ok_probe())
        for target in (
            patch.object(settings, "NATIVE_CAMERA_ALLOWED_NETWORKS", list(ALLOWED)),
            patch(f"{SVC}.probe_rtsp", self.probe),
        ):
            target.start()
            self.addCleanup(target.stop)

        self.logs = _LogCapture()
        logging.getLogger().addHandler(self.logs)
        self._old_level = logging.getLogger().level
        logging.getLogger().setLevel(logging.DEBUG)

    async def asyncTearDown(self):
        logging.getLogger().removeHandler(self.logs)
        logging.getLogger().setLevel(self._old_level)
        for message in self.logs.messages:
            self.assertNotIn(SECRET, message, "password leaked into a log message")
        await self.manager.close()
        uninstall_fake_mediamtx()
        await self.engine.dispose()
        self.sync.dispose()

    # helpers
    def rtsp_payload(self, **overrides):
        from app.modules.vms.schemas.native_camera import NativeCameraCreate
        values = dict(connection_type="rtsp", camera_id="CAM-001", name="Gate North",
                      ip_address="10.20.1.5", rtsp_port=554, rtsp_path="/live/main",
                      username="admin", password=SECRET, latitude=12.5, longitude=77.25,
                      location="North gate", manufacturer="Acme")
        values.update(overrides)
        return NativeCameraCreate(**values)

    async def create(self, payload=None, **kwargs):
        from app.modules.vms.services.native_camera_service import NativeCameraService
        async with self.Session() as db:
            return await NativeCameraService(db, **kwargs).create(payload or self.rtsp_payload())

    async def expect_error(self, coro, status, code):
        from app.modules.vms.services.native_camera_service import NativeCameraError
        with self.assertRaises(NativeCameraError) as ctx:
            await coro
        self.assertEqual((ctx.exception.status_code, ctx.exception.code), (status, code))
        self.assertNotIn(SECRET, ctx.exception.message)
        return ctx.exception

    def count(self, table):
        with self.sync.connect() as conn:
            return conn.exec_driver_sql(f"SELECT count(*) FROM {table}").scalar()

    def raw_camera(self, camera_id):
        with self.sync.connect() as conn:
            return dict(conn.exec_driver_sql(
                "SELECT * FROM vms_cameras WHERE id = %(id)s", {"id": str(camera_id)}).mappings().one())


class CreateTests(NativeCameraTestBase):

    async def test_create_rtsp_with_path_persists_safely_and_registers(self):
        from app.core.encryption import decrypt_password
        cam = await self.create()

        row = self.raw_camera(cam.id)
        self.assertEqual((row["provider"], row["provider_camera_id"]), ("native_rtsp", "CAM-001"))
        self.assertIsNone(row["vms_config_id"])
        self.assertTrue(row["is_selected"])
        self.assertEqual(row["stream_url"], "rtsp://10.20.1.5:554/live/main")
        self.assertEqual(row["source_username"], "admin")
        self.assertNotEqual(row["source_password_encrypted"], SECRET)
        self.assertEqual(decrypt_password(row["source_password_encrypted"]), SECRET)
        self.assertNotIn(SECRET, json.dumps(row["extra_data"]))
        self.assertEqual(row["extra_data"]["native"]["connection_state"], "connected")
        self.assertEqual(row["status"], "online")

        with self.sync.connect() as conn:
            asset = conn.exec_driver_sql(
                "SELECT type, status, name, ST_Y(location::geometry) lat, ST_X(location::geometry) lon "
                "FROM assets WHERE id = %(id)s", {"id": str(row["asset_id"])}).mappings().one()
        self.assertEqual((asset["type"], asset["status"], asset["name"]), ("CAMERA", "ACTIVE", "Gate North"))
        self.assertAlmostEqual(asset["lat"], 12.5)
        self.assertAlmostEqual(asset["lon"], 77.25)

        path = f"camera_{cam.id}"
        self.assertEqual(self.fake.paths[path]["source"], f"rtsp://admin:{'S3cr3t-Pa55%21'}@10.20.1.5:554/live/main")
        self.assertTrue(self.fake.paths[path]["sourceOnDemand"])
        self.assertEqual(self.fake.writes(), [("add", path)])
        dumped = cam.model_dump_json()
        self.assertNotIn(SECRET, dumped)
        self.assertTrue(cam.has_password)
        self.assertNotIn("password\":", dumped.replace("has_password\":", ""))

    async def test_create_from_complete_url_moves_credentials_out(self):
        cam = await self.create(self.rtsp_payload(
            rtsp_path=None, username=None, password=None,
            rtsp_url="rtsp://viewer:p%40ss@10.20.1.5:8554/Streaming/Channels/101"))
        row = self.raw_camera(cam.id)
        self.assertEqual(row["stream_url"], "rtsp://10.20.1.5:8554/Streaming/Channels/101")
        self.assertEqual(row["source_username"], "viewer")
        self.assertNotIn("p@ss", json.dumps(row["extra_data"]))
        self.assertEqual(self.fake.paths[f"camera_{cam.id}"]["source"],
                         "rtsp://viewer:p%40ss@10.20.1.5:8554/Streaming/Channels/101")

    async def test_duplicate_camera_id_rejected(self):
        await self.create()
        await self.expect_error(self.create(self.rtsp_payload(ip_address="10.20.1.6")), 409, "camera_id_exists")
        self.assertEqual(self.count("vms_cameras"), 1)
        self.assertEqual(self.count("assets"), 1)
        self.assertEqual(len(self.fake.paths), 1)

    async def _concurrent_duplicates(self):
        from app.modules.vms.services.native_camera_service import NativeCameraError
        results = await asyncio.gather(self.create(), self.create(self.rtsp_payload(ip_address="10.20.1.6")),
                                       return_exceptions=True)
        errors = [r for r in results if isinstance(r, NativeCameraError)]
        created = [r for r in results if not isinstance(r, Exception)]
        self.assertEqual(len(created), 1, results)
        self.assertEqual([e.code for e in errors], ["camera_id_exists"])
        self.assertEqual(self.count("vms_cameras"), 1)
        self.assertEqual(len(self.fake.paths), 1)

    async def test_concurrent_duplicates_with_unique_index(self):
        await self._concurrent_duplicates()

    async def test_concurrent_duplicates_without_unique_index(self):
        with self.sync.begin() as conn:
            conn.exec_driver_sql(f"DROP INDEX IF EXISTS {NATIVE_INDEX}")
        await self._concurrent_duplicates()

    async def test_invalid_rtsp_url(self):
        await self.expect_error(self.create(self.rtsp_payload(rtsp_path=None, rtsp_url="http://10.20.1.5/x")),
                                400, "invalid_rtsp_scheme")
        await self.expect_error(self.create(self.rtsp_payload(rtsp_path=None, rtsp_url="rtsp://10.20.9.9/x")),
                                400, "rtsp_host_mismatch")
        self.assertEqual(self.count("vms_cameras"), 0)
        self.assertEqual(self.fake.writes(), [])

    async def test_probe_failures_leave_nothing_behind(self):
        for code in ("auth_failed", "unreachable", "timeout", "stream_not_found", "no_video"):
            with self.subTest(code=code):
                self.probe.return_value = failed_probe(code)
                await self.expect_error(self.create(), 422, code)
        self.assertEqual(self.count("vms_cameras"), 0)
        self.assertEqual(self.count("assets"), 0)
        self.assertEqual(self.fake.writes(), [])

    async def test_allowlist_not_configured_denies_before_any_connection(self):
        from app.config import settings
        with patch.object(settings, "NATIVE_CAMERA_ALLOWED_NETWORKS", []):
            await self.expect_error(self.create(), 400, "allowlist_not_configured")
        await self.expect_error(self.create(self.rtsp_payload(ip_address="169.254.169.254")),
                                400, "address_not_permitted")
        self.probe.assert_not_called()
        self.assertEqual(self.fake.writes(), [])

    async def test_mediamtx_registration_failure_rolls_back(self):
        with patch.object(self.manager, "add_path_if_absent", AsyncMock(return_value="failed")):
            await self.expect_error(self.create(), 502, "mediamtx_registration_failed")
        self.assertEqual(self.count("vms_cameras"), 0)
        self.assertEqual(self.count("assets"), 0)

    async def test_mediamtx_unreachable_rolls_back(self):
        self.fake.reachable = False
        await self.expect_error(self.create(), 502, "mediamtx_registration_failed")
        self.assertEqual(self.count("vms_cameras"), 0)

    async def test_database_commit_failure_removes_only_the_new_path(self):
        from app.modules.vms.services.native_camera_service import NativeCameraService
        self.fake.seed("camera_other", "rtsp://10.9.9.9/keep")
        async with self.Session() as db:
            with patch.object(db, "commit", AsyncMock(side_effect=RuntimeError("db down"))):
                await self.expect_error(NativeCameraService(db).create(self.rtsp_payload()), 500, "create_failed")
        self.assertEqual(list(self.fake.paths), ["camera_other"])
        self.assertEqual(self.fake.paths["camera_other"]["source"], "rtsp://10.9.9.9/keep")
        self.assertEqual(self.fake.touched("camera_other"), [])
        self.assertEqual(self.count("vms_cameras"), 0)
        self.assertEqual(self.count("assets"), 0)

    async def test_existing_path_with_same_name_is_never_overwritten(self):
        fixed = uuid.UUID("11111111-2222-3333-4444-555555555555")
        self.fake.seed(f"camera_{fixed}", "rtsp://10.9.9.9/foreign")
        with patch(f"{SVC}.uuid.uuid4", return_value=fixed):
            await self.expect_error(self.create(), 502, "mediamtx_registration_failed")
        self.assertEqual(self.fake.paths[f"camera_{fixed}"]["source"], "rtsp://10.9.9.9/foreign")
        self.assertEqual(self.fake.touched(f"camera_{fixed}"), ["add"])  # no patch, no delete
        self.assertEqual(self.count("vms_cameras"), 0)

    async def test_onvif_create_uses_server_resolved_stream_and_device_info(self):
        mock = units.OnvifMock({
            "GetDeviceInformation": units.DEVICE_INFO, "GetServices": units.services(),
            "GetProfiles": units.media2_profiles(("main", "MainStream", 1920, 1080), ("sub", "SubStream", 640, 360)),
            "GetStreamUri": units.stream_uri_media2,
        })
        import httpx
        payload = self.rtsp_payload(connection_type="onvif", camera_id="ONVIF-1", rtsp_path=None,
                                    manufacturer=None, onvif_port=80, onvif_profile_token="main",
                                    onvif_sub_profile_token="sub")
        cam = await self.create(payload, onvif_transport=httpx.MockTransport(mock.handler))
        self.assertEqual(cam.provider, "native_onvif")
        self.assertEqual((cam.manufacturer, cam.model, cam.serial_number), ("Acme", "X1", "SN123"))
        self.assertEqual((cam.onvif_profile_token, cam.onvif_profile_name), ("main", "MainStream"))
        self.assertEqual(cam.stream_url, "rtsp://10.20.1.5:8554/Streaming/101")
        self.assertEqual(cam.stream_url_secondary, "rtsp://10.20.1.5:554/Streaming/102")
        row = self.raw_camera(cam.id)
        self.assertEqual(row["resolution"], "1920x1080")
        # Camera-advertised host and embedded credentials are discarded.
        self.assertEqual(self.fake.paths[f"camera_{cam.id}"]["source"],
                         "rtsp://admin:S3cr3t-Pa55%21@10.20.1.5:8554/Streaming/101")

    async def test_onvif_invalid_credentials(self):
        import httpx
        mock = units.OnvifMock({"GetDeviceInformation": (401, "")})
        payload = self.rtsp_payload(connection_type="onvif", rtsp_path=None, onvif_profile_token="main")
        await self.expect_error(self.create(payload, onvif_transport=httpx.MockTransport(mock.handler)),
                                401, "onvif_auth_failed")
        self.assertEqual(self.count("vms_cameras"), 0)


class UnmigratedDatabaseTests(NativeCameraTestBase):
    MIGRATED = False

    async def test_native_routes_refuse_without_touching_anything(self):
        await self.expect_error(self.create(), 503, "migration_required")
        self.probe.assert_not_called()
        self.assertEqual(self.count("vms_cameras"), 0)
        self.assertEqual(self.fake.requests, [])


class UpdateAndTestTests(NativeCameraTestBase):

    async def asyncSetUp(self):
        await super().asyncSetUp()
        self.cam = await self.create()
        self.path = f"camera_{self.cam.id}"
        self.original_source = self.fake.paths[self.path]["source"]
        self.fake.clear_log()

    async def update(self, **fields):
        from app.modules.vms.schemas.native_camera import NativeCameraUpdate
        from app.modules.vms.services.native_camera_service import NativeCameraService
        async with self.Session() as db:
            return await NativeCameraService(db).update(self.cam.id, NativeCameraUpdate(**fields))

    async def test_metadata_only_update_does_not_touch_mediamtx(self):
        updated = await self.update(name="Gate North 2", description="Pole 4", latitude=13.0, longitude=78.0)
        self.assertEqual((updated.name, updated.description, updated.latitude), ("Gate North 2", "Pole 4", 13.0))
        self.assertEqual(self.fake.requests, [])
        with self.sync.connect() as conn:
            self.assertEqual(conn.exec_driver_sql("SELECT name FROM assets").scalar(), "Gate North 2")

    async def test_connection_change_patches_path(self):
        updated = await self.update(rtsp_path="/live/sub", password="N3w-Pass")
        self.assertEqual(updated.stream_url, "rtsp://10.20.1.5:554/live/sub")
        self.assertEqual(self.fake.paths[self.path]["source"], "rtsp://admin:N3w-Pass@10.20.1.5:554/live/sub")
        self.assertEqual(self.fake.writes(), [("patch", self.path)])

    async def test_failed_probe_changes_nothing(self):
        before = self.raw_camera(self.cam.id)
        self.probe.return_value = failed_probe("auth_failed")
        await self.expect_error(self.update(ip_address="10.20.1.9"), 422, "auth_failed")
        self.assertEqual(self.raw_camera(self.cam.id), before)
        self.assertEqual(self.fake.paths[self.path]["source"], self.original_source)
        self.assertEqual(self.fake.writes(), [])

    async def test_mediamtx_patch_failure_rolls_back_database(self):
        before = self.raw_camera(self.cam.id)
        self.fake.fail[("patch", self.path)] = 500
        await self.expect_error(self.update(rtsp_path="/live/sub"), 502, "mediamtx_update_failed")
        self.assertEqual(self.raw_camera(self.cam.id), before)
        self.assertEqual(self.fake.paths[self.path]["source"], self.original_source)

    async def test_database_failure_after_patch_restores_previous_source(self):
        from app.modules.vms.schemas.native_camera import NativeCameraUpdate
        from app.modules.vms.services.native_camera_service import NativeCameraService
        before = self.raw_camera(self.cam.id)
        async with self.Session() as db:
            with patch.object(db, "commit", AsyncMock(side_effect=RuntimeError("db down"))):
                await self.expect_error(
                    NativeCameraService(db).update(self.cam.id, NativeCameraUpdate(rtsp_path="/live/sub")),
                    500, "update_failed")
        self.assertEqual(self.fake.paths[self.path]["source"], self.original_source)
        self.assertEqual(self.fake.writes(), [("patch", self.path), ("patch", self.path)])
        self.assertEqual(self.raw_camera(self.cam.id), before)

    async def test_test_connection_updates_state(self):
        from app.modules.vms.services.native_camera_service import NativeCameraService
        self.probe.return_value = failed_probe("unreachable")
        async with self.Session() as db:
            result = await NativeCameraService(db).test_existing(self.cam.id)
        self.assertEqual((result.ok, result.code, result.connection_state), (False, "unreachable", "offline"))
        self.assertTrue(result.mediamtx_path_registered)
        row = self.raw_camera(self.cam.id)
        self.assertEqual((row["status"], row["is_connected"]), ("offline", False))

        self.probe.return_value = ok_probe()
        self.fake.ready.add(self.path)
        async with self.Session() as db:
            result = await NativeCameraService(db).test_existing(self.cam.id)
        self.assertEqual((result.ok, result.connection_state, result.mediamtx_path_ready), (True, "streaming", True))
        self.assertEqual(self.fake.writes(), [])


class ApiTests(NativeCameraTestBase):

    def _app(self, role="ADMIN"):
        from fastapi import FastAPI
        from app.database import get_db
        from app.deps import get_current_user_claims
        from app.modules.vms.api.native_cameras import router

        app = FastAPI()
        app.include_router(router)

        async def _db():
            async with self.Session() as db:
                yield db

        app.dependency_overrides[get_db] = _db
        app.dependency_overrides[get_current_user_claims] = lambda: {"role": role, "sub": str(uuid.uuid4())}
        return app

    def _client(self, role="ADMIN"):
        import httpx
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=self._app(role)), base_url="http://test")

    async def test_create_get_update_never_return_secrets(self):
        body = self.rtsp_payload().model_dump()
        async with self._client() as client:
            created = await client.post("/api/vms/native-cameras", json=body)
            self.assertEqual(created.status_code, 201, created.text)
            cam_id = created.json()["id"]
            got = await client.get(f"/api/vms/native-cameras/{cam_id}")
            updated = await client.put(f"/api/vms/native-cameras/{cam_id}", json={"name": "Renamed"})
            caps = await client.get("/api/vms/native-cameras/capabilities")
            listed = await client.get("/api/vms/native-cameras")
        self.assertEqual([c["id"] for c in listed.json()], [cam_id])
        self.assertEqual(listed.json()[0]["event_count"], 0)
        for response in (created, got, updated, listed):
            self.assertEqual(response.status_code // 100, 2, response.text)
            self.assertNotIn(SECRET, response.text)
            self.assertNotIn("S3cr3t", response.text)
            self.assertNotIn('"password"', response.text)
        self.assertTrue(got.json()["has_password"])
        self.assertEqual(updated.json()["name"], "Renamed")
        self.assertEqual(caps.json(), {"schema_ready": True, "allowlist_configured": True, "mediamtx_enabled": True})

    async def test_errors_are_structured(self):
        body = self.rtsp_payload(ip_address="8.8.8.8").model_dump()
        async with self._client() as client:
            response = await client.post("/api/vms/native-cameras", json=body)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["code"], "address_not_permitted")

    async def test_non_admin_is_forbidden(self):
        body = self.rtsp_payload().model_dump()
        async with self._client(role="OPERATOR") as client:
            responses = [
                await client.post("/api/vms/native-cameras", json=body),
                await client.post("/api/vms/native-cameras/rtsp/test", json={"ip_address": "10.20.1.5"}),
                await client.post("/api/vms/native-cameras/onvif/inspect", json={"ip_address": "10.20.1.5"}),
                await client.get("/api/vms/native-cameras/capabilities"),
            ]
        self.assertEqual([r.status_code for r in responses], [403, 403, 403, 403])
        self.assertEqual(self.count("vms_cameras"), 0)
        self.probe.assert_not_called()

    async def test_unknown_fields_rejected(self):
        body = {**self.rtsp_payload().model_dump(), "stream_url": "rtsp://x"}
        async with self._client() as client:
            response = await client.post("/api/vms/native-cameras", json=body)
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
