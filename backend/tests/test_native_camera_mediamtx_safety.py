"""MediaMTX safety tests for native cameras on a mixed i2V / Milestone / native fleet.

Proves:
- reconcile (full Sync, per-config Sync, select/deselect) never overwrites or
  deletes a working native path, and never sends anything for a native camera
  whose credentials cannot be decrypted or whose source is invalid/not permitted;
- existing paths with a different source are left untouched (ownership check);
- i2V / Milestone paths keep exactly their existing behaviour;
- deselect / hard delete of a native camera only remove its own path;
- live playback re-adds a missing native path (never patches).

Real PostgreSQL (native_camera_test), fake MediaMTX, mocked RTSP probe.
Run in its own process:
    python -m unittest tests.test_native_camera_mediamtx_safety -v
"""

from __future__ import annotations

import sys
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_camera_support import (  # noqa: E402  (must precede app imports)
    FakeProvider, ProviderRegistry, RedisCatalog, row_snapshot,
)
import test_native_camera_service as svc  # noqa: E402
from test_vms_regression_existing_providers import I2V_CAMERA, MS_CAMERA  # noqa: E402

MS_SOURCE = "rtsp://msuser:mspass@10.0.0.5:554/live/ms-cam-1"
I2V_SOURCE = "rtsp://admin:admin@10.0.0.6:8801/i2v-7"


class MixedFleetBase(svc.NativeCameraTestBase):
    """Milestone + i2V (+ legacy i2V) + two native cameras."""

    async def asyncSetUp(self):
        await super().asyncSetUp()
        from app.core.encryption import encrypt_password
        from app.models import Asset, VMSCamera, VMSConfiguration
        from app.modules.vms.adapters.factory import VMSProviderFactory
        from app.modules.vms.services.camera_service import CameraService

        self.registry = ProviderRegistry()
        self.redis = RedisCatalog()
        store, get = self.redis.patches()
        for target in (
            patch.object(VMSProviderFactory, "get_or_create", side_effect=self.registry.get_or_create),
            patch.object(CameraService, "_store_catalog_in_redis", store),
            patch.object(CameraService, "_get_catalog_from_redis", get),
        ):
            target.start()
            self.addCleanup(target.stop)

        async with self.Session() as db:
            ms_cfg = VMSConfiguration(name="Milestone A", provider="milestone", host="10.0.0.5", api_port=443,
                                      username="msuser", encrypted_password=encrypt_password("mspass"))
            i2v_cfg = VMSConfiguration(name="i2V A", provider="i2v", host="10.0.0.6", api_port=8800,
                                       username="admin", encrypted_password=encrypt_password("i2vpass"))
            db.add_all([ms_cfg, i2v_cfg])
            await db.commit()
            self.ms_cfg_id, self.i2v_cfg_id = ms_cfg.id, i2v_cfg.id
        self.registry.by_config[str(self.ms_cfg_id)] = FakeProvider("milestone", [MS_CAMERA])
        self.registry.by_config[str(self.i2v_cfg_id)] = FakeProvider("i2v", [I2V_CAMERA])

        async with self.Session() as db:
            self.ms = await CameraService(db).select_from_catalog(self.ms_cfg_id, MS_CAMERA["id"], dict(MS_CAMERA))
        async with self.Session() as db:
            self.i2v = await CameraService(db).select_from_catalog(self.i2v_cfg_id, I2V_CAMERA["id"],
                                                                   dict(I2V_CAMERA))
        async with self.Session() as db:
            asset = Asset(name="Legacy i2V", type="CAMERA", status="ACTIVE")
            db.add(asset)
            await db.flush()
            legacy = VMSCamera(asset_id=asset.id, provider="i2v", provider_camera_id="legacy-9",
                               name="Legacy i2V", is_selected=True, stream_url="rtsp://10.0.0.6:8801/legacy-9")
            db.add(legacy)
            await db.commit()
            self.legacy_id = legacy.id

        self.nat1 = await self.create()
        self.nat2 = await self.create(self.rtsp_payload(camera_id="CAM-002", name="Gate South",
                                                        ip_address="10.20.1.6", rtsp_path="/live/b"))
        self.p_ms, self.p_i2v = f"camera_{self.ms.id}", f"camera_{self.i2v.id}"
        self.p_legacy = f"camera_{self.legacy_id}"
        self.p_n1, self.p_n2 = f"camera_{self.nat1.id}", f"camera_{self.nat2.id}"
        self.n1_source = self.fake.paths[self.p_n1]["source"]
        self.n2_source = self.fake.paths[self.p_n2]["source"]
        self.fake.clear_log()

    # helpers
    def native_writes(self):
        return [w for w in self.fake.writes() if w[1] in (self.p_n1, self.p_n2)]

    def corrupt_password(self, camera_id):
        with self.sync.begin() as conn:
            conn.exec_driver_sql(
                "UPDATE vms_cameras SET source_password_encrypted = 'Z2FyYmFnZQ==' WHERE id = %(id)s",
                {"id": str(camera_id)})

    def set_native_field(self, camera_id, key, value):
        import json
        with self.sync.begin() as conn:
            conn.exec_driver_sql(
                "UPDATE vms_cameras SET extra_data = jsonb_set(extra_data, %(path)s, %(value)s::jsonb) "
                "WHERE id = %(id)s",
                {"path": "{native," + key + "}", "value": json.dumps(value), "id": str(camera_id)})

    async def full_sync(self):
        from app.modules.vms.services.sync_service import SyncService
        async with self.Session() as db:
            return await SyncService(db).sync_cameras()

    async def reconcile(self, **kwargs):
        from app.modules.vms.services.camera_service import CameraService
        async with self.Session() as db:
            return await CameraService(db).reconcile_mediamtx(**kwargs)


class ReconcileSafetyTests(MixedFleetBase):

    async def test_full_sync_keeps_native_paths_and_existing_behaviour(self):
        stats = await self.full_sync()
        self.assertEqual(stats["status"], "success")
        self.assertEqual(self.native_writes(), [])                      # no add / patch / delete
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(self.fake.paths[self.p_n2]["source"], self.n2_source)
        self.assertEqual(self.fake.paths[self.p_ms]["source"], MS_SOURCE)
        self.assertEqual(self.fake.paths[self.p_i2v]["source"], I2V_SOURCE)
        # i2V / Milestone: same add -> exists -> patch sequence as before native support.
        self.assertEqual(self.fake.touched(self.p_ms), ["add", "patch"])
        self.assertEqual(self.fake.touched(self.p_i2v), ["add", "patch"])
        self.assertEqual(stats["streams"]["managed_camera_count"], 5)
        self.assertEqual(stats["streams"]["media_mtx_paths_removed"], 0)

    async def test_full_sync_restores_missing_native_path(self):
        del self.fake.paths[self.p_n1]
        await self.full_sync()
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(self.native_writes(), [("add", self.p_n1)])

    async def test_undecryptable_credentials_never_touch_mediamtx(self):
        self.corrupt_password(self.nat1.id)
        await self.full_sync()                                    # path present
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        del self.fake.paths[self.p_n2]
        self.corrupt_password(self.nat2.id)
        self.fake.clear_log()
        await self.full_sync()                                    # path missing
        self.assertNotIn(self.p_n2, self.fake.paths)              # not re-added without credentials
        self.assertEqual(self.native_writes(), [])
        self.assertIn(self.p_n1, self.fake.paths)                 # never deleted either

    async def test_source_no_longer_permitted_is_left_alone(self):
        from app.config import settings
        del self.fake.paths[self.p_n2]
        with patch.object(settings, "NATIVE_CAMERA_ALLOWED_NETWORKS", []):
            await self.full_sync()
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertNotIn(self.p_n2, self.fake.paths)
        self.assertEqual(self.native_writes(), [])

    async def test_malformed_stored_source_is_left_alone(self):
        self.set_native_field(self.nat1.id, "rtsp_path", "/bad path@x")
        self.set_native_field(self.nat2.id, "ip_address", "not-an-ip")
        del self.fake.paths[self.p_n2]
        await self.full_sync()
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertNotIn(self.p_n2, self.fake.paths)
        self.assertEqual(self.native_writes(), [])

    async def test_existing_path_with_foreign_source_is_never_overwritten(self):
        self.fake.paths[self.p_n1]["source"] = "rtsp://10.9.9.9/someone-else"
        await self.full_sync()
        await self.reconcile(provider="native_rtsp")
        self.assertEqual(self.fake.paths[self.p_n1]["source"], "rtsp://10.9.9.9/someone-else")
        self.assertEqual(self.native_writes(), [])

    async def test_per_config_sync_never_touches_native_paths(self):
        await self.reconcile(config_id=self.ms_cfg_id)
        self.assertEqual(self.fake.touched(self.p_n1), [])
        self.assertEqual(self.fake.touched(self.p_n2), [])
        self.assertEqual(self.fake.touched(self.p_i2v), [])

    async def test_native_rows_untouched_by_milestone_sync_and_status_refresh(self):
        from app.modules.vms.services.camera_service import CameraService
        from app.modules.vms.services.sync_service import SyncService
        before = row_snapshot(self.sync, self.nat1.id)
        async with self.Session() as db:
            await CameraService(db).sync_from_provider("milestone", [], config_id=self.ms_cfg_id)
        async with self.Session() as db:
            await SyncService(db).update_statuses()
        self.assertEqual(row_snapshot(self.sync, self.nat1.id), before)
        self.assertEqual(row_snapshot(self.sync, self.ms.id)["status"], "inactive")

    async def test_deselect_and_reselect_native_camera(self):
        from app.modules.vms.services.camera_service import CameraService
        async with self.Session() as db:
            await CameraService(db).set_camera_selected(self.nat1.id, False)
        self.assertNotIn(self.p_n1, self.fake.paths)
        self.assertEqual(self.fake.writes(), [("delete", self.p_n1)])
        async with self.Session() as db:
            await CameraService(db).set_camera_selected(self.nat1.id, True)
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(self.fake.touched(self.p_n1), ["delete", "config_get", "add"])
        for name in (self.p_ms, self.p_i2v, self.p_legacy, self.p_n2):
            self.assertEqual(self.fake.touched(name), [])

    async def test_hard_delete_native_removes_only_its_path_and_rows(self):
        from app.models import Alert
        from app.modules.vms.services.camera_service import CameraService
        async with self.Session() as db:
            db.add_all([Alert(asset_id=self.nat1.asset_id, alert_name="n"),
                        Alert(asset_id=self.ms_asset_id(), alert_name="m")])
            await db.commit()
        async with self.Session() as db:
            result = await CameraService(db).hard_delete_camera(self.nat1.id, actor="t")
        self.assertEqual(result["alerts"], 1)
        self.assertEqual(self.fake.writes(), [("delete", self.p_n1)])
        self.assertEqual(self.count("vms_cameras"), 4)
        self.assertEqual(self.count("alerts"), 1)                 # Milestone alert kept
        self.assertEqual(self.fake.paths[self.p_ms]["source"], MS_SOURCE)

    def ms_asset_id(self):
        return row_snapshot(self.sync, self.ms.id)["asset_id"]


class PlaybackTests(MixedFleetBase):

    def _app(self):
        from fastapi import FastAPI
        from app.database import get_db
        from app.deps import get_current_user_claims
        from app.modules.vms.api.router import router

        app = FastAPI()
        app.include_router(router)

        async def _db():
            async with self.Session() as db:
                yield db

        app.dependency_overrides[get_db] = _db
        app.dependency_overrides[get_current_user_claims] = lambda: {"role": "ADMIN", "sub": str(uuid.uuid4())}
        return app

    async def _post(self, camera_id):
        import httpx
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self._app()), base_url="http://test") as c:
            return await c.post(f"/api/vms/cameras/{camera_id}/stream/webrtc")

    async def test_native_webrtc_session_readds_missing_path(self):
        from native_camera_support import MEDIAMTX_TEST_WEBRTC
        del self.fake.paths[self.p_n1]
        response = await self._post(self.nat1.id)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["whep_url"], f"{MEDIAMTX_TEST_WEBRTC}/{self.p_n1}/whep")
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(self.fake.touched(self.p_n1), ["config_get", "add"])

    async def test_native_webrtc_session_with_path_present_writes_nothing(self):
        response = await self._post(self.nat1.id)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.fake.writes(), [])
        self.assertNotIn("S3cr3t", response.text)

    async def test_existing_provider_webrtc_unchanged(self):
        response = await self._post(self.i2v.id)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.fake.requests, [])

    async def test_native_camera_list_entry_has_no_credentials(self):
        import httpx
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self._app()), base_url="http://test") as c:
            response = await c.get("/api/vms/cameras")
        self.assertEqual(response.status_code, 200)
        native = [i for i in response.json() if i["provider"].startswith("native_")]
        self.assertEqual(len(native), 2)
        self.assertNotIn("S3cr3t", response.text)
        self.assertNotIn("source_password", response.text)
        self.assertEqual(native[0]["stream_url"].count("@"), 0)


if __name__ == "__main__":
    unittest.main()
