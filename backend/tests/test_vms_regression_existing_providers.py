"""Characterization tests for existing i2V and Milestone camera behaviour.

Written against the code BEFORE native-camera support was added, so they record
the baseline. They must keep passing unchanged after every native-camera change.

Real PostgreSQL (disposable native_camera_test database), fake MediaMTX control
API, fake VMS provider adapters. See native_camera_support.py for setup.

Run in its own process:
    python -m unittest tests.test_vms_regression_existing_providers -v
"""

from __future__ import annotations

import sys
import unittest
import uuid
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_camera_support import (  # noqa: E402  (must precede app imports)
    MEDIAMTX_TEST_WEBRTC, RAW_URL, SKIP_REASON, FakeMediaMTX, FakeProvider,
    ProviderRegistry, RedisCatalog, async_engine, install_fake_mediamtx,
    rebuild_schema, row_snapshot, sync_engine, uninstall_fake_mediamtx,
)

MANAGED_KEYS = {
    "id", "name", "external_id", "provider", "asset_id", "is_selected", "location",
    "created_at", "vms_config_id", "lat", "lon", "status", "event_count",
}
CAMERA_RESPONSE_KEYS = {
    "id", "provider", "provider_camera_id", "vms_config_id", "name", "group_id",
    "location", "is_ptz", "is_recording", "has_audio", "status", "stream_url",
    "stream_url_secondary", "resolution", "codec", "fps", "lat", "lon", "extra_data",
    "is_connected", "is_selected", "created_at", "updated_at", "last_seen", "group_name",
}

MS_CAMERA = {"id": "ms-cam-1", "name": "MS Gate", "status": "online",
             "stream_url": "rtsp://10.0.0.5:554/live/ms-cam-1"}
MS_CAMERA_2 = {"id": "ms-cam-2", "name": "MS Yard", "status": "online",
               "stream_url": "rtsp://10.0.0.5:554/live/ms-cam-2"}
I2V_CAMERA = {"id": "i2v-7", "name": "i2V Fence", "status": "online",
              "stream_url": "rtsp://10.0.0.6:8801/i2v-7"}


@unittest.skipUnless(RAW_URL, SKIP_REASON)
class ExistingProviderRegressionTests(unittest.IsolatedAsyncioTestCase):
    # False reruns every test on a database without the native-camera migration
    # (see test_native_camera_schema_compat.py).
    MIGRATED = True

    async def asyncSetUp(self):
        from sqlalchemy.ext.asyncio import async_sessionmaker
        from app.database import AsyncSessionLocal
        from app.core.encryption import encrypt_password
        from app.models import VMSConfiguration
        from app.modules.vms.adapters.factory import VMSProviderFactory
        from app.modules.vms.services.camera_service import CameraService

        self.sync = sync_engine()
        rebuild_schema(self.sync, migrated=self.MIGRATED)
        self.engine = async_engine()
        kw = {k: v for k, v in AsyncSessionLocal.kw.items() if k != "bind"}
        self.Session = async_sessionmaker(self.engine, **kw)

        self.fake = FakeMediaMTX()
        self.manager = install_fake_mediamtx(self.fake)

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
            self.ms_cfg = VMSConfiguration(
                name="Milestone A", provider="milestone", host="10.0.0.5", api_port=443,
                username="msuser", encrypted_password=encrypt_password("mspass"), is_enabled=True,
            )
            self.i2v_cfg = VMSConfiguration(
                name="i2V A", provider="i2v", host="10.0.0.6", api_port=8800,
                username="admin", encrypted_password=encrypt_password("i2vpass"), is_enabled=True,
            )
            db.add_all([self.ms_cfg, self.i2v_cfg])
            await db.commit()
            self.ms_cfg_id, self.i2v_cfg_id = self.ms_cfg.id, self.i2v_cfg.id

        self.ms_provider = FakeProvider("milestone", [MS_CAMERA, MS_CAMERA_2])
        self.i2v_provider = FakeProvider("i2v", [I2V_CAMERA])
        self.registry.by_config[str(self.ms_cfg_id)] = self.ms_provider
        self.registry.by_config[str(self.i2v_cfg_id)] = self.i2v_provider

    async def asyncTearDown(self):
        await self.manager.close()
        uninstall_fake_mediamtx()
        await self.engine.dispose()
        self.sync.dispose()

    # ─── helpers ──────────────────────────────────────────────────────────────

    async def _select(self, cfg_id, cam: dict):
        from app.modules.vms.services.camera_service import CameraService
        async with self.Session() as db:
            return await CameraService(db).select_from_catalog(cfg_id, cam["id"], dict(cam))

    async def _select_both(self):
        ms = await self._select(self.ms_cfg_id, MS_CAMERA)
        i2v = await self._select(self.i2v_cfg_id, I2V_CAMERA)
        return ms, i2v

    async def _add_legacy_i2v(self):
        """Legacy i2V row without a VMS configuration (exists in real deployments)."""
        from app.models import Asset, VMSCamera
        async with self.Session() as db:
            asset = Asset(name="Legacy i2V", type="CAMERA", status="ACTIVE")
            db.add(asset)
            await db.flush()
            cam = VMSCamera(
                asset_id=asset.id, provider="i2v", provider_camera_id="legacy-9", name="Legacy i2V",
                is_selected=True, stream_url="rtsp://10.0.0.6:8801/legacy-9",
                extra_data={"resource_username": "u", "resource_password": "p"},
            )
            db.add(cam)
            await db.commit()
            return cam.id

    # ─── selection ────────────────────────────────────────────────────────────

    async def test_select_from_catalog_creates_asset_camera_and_paths(self):
        from sqlalchemy import select
        from app.models import Asset, VMSCamera

        ms, i2v = await self._select_both()
        async with self.Session() as db:
            cams = {c.provider: c for c in (await db.execute(select(VMSCamera))).scalars()}
            assets = (await db.execute(select(Asset))).scalars().all()
        self.assertEqual(len(assets), 2)
        self.assertTrue(all(a.type == "CAMERA" and a.status == "ACTIVE" for a in assets))
        self.assertEqual(cams["milestone"].vms_config_id, self.ms_cfg_id)
        self.assertTrue(cams["milestone"].is_selected)
        self.assertEqual(cams["milestone"].stream_url, MS_CAMERA["stream_url"])

        ms_path, i2v_path = f"camera_{ms.id}", f"camera_{i2v.id}"
        # Milestone: config credentials injected; i2V: proxy admin:admin injected.
        self.assertEqual(self.fake.paths[ms_path]["source"], "rtsp://msuser:mspass@10.0.0.5:554/live/ms-cam-1")
        self.assertEqual(self.fake.paths[i2v_path]["source"], "rtsp://admin:admin@10.0.0.6:8801/i2v-7")
        for name in (ms_path, i2v_path):
            self.assertEqual(self.fake.paths[name]["sourceProtocol"], "tcp")
            self.assertTrue(self.fake.paths[name]["sourceOnDemand"])

    async def test_select_existing_camera_is_idempotent(self):
        from sqlalchemy import func, select
        from app.models import Asset, VMSCamera

        first = await self._select(self.ms_cfg_id, MS_CAMERA)
        second = await self._select(self.ms_cfg_id, MS_CAMERA)
        self.assertEqual(first.id, second.id)
        async with self.Session() as db:
            self.assertEqual((await db.execute(select(func.count()).select_from(VMSCamera))).scalar(), 1)
            self.assertEqual((await db.execute(select(func.count()).select_from(Asset))).scalar(), 1)
        # Second selection re-registers: add -> exists -> patch with the same source.
        self.assertEqual(self.fake.touched(f"camera_{first.id}"), ["add", "add", "patch"])

    async def test_deselect_removes_only_own_path_and_keeps_alerts(self):
        from sqlalchemy import select
        from app.models import Alert, VMSCamera
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        async with self.Session() as db:
            asset_id = (await db.execute(select(VMSCamera.asset_id).where(VMSCamera.id == ms.id))).scalar()
            db.add(Alert(asset_id=asset_id, alert_name="Intrusion", alert_type="INTRUSION_DETECTED"))
            await db.commit()
        i2v_before = row_snapshot(self.sync, i2v.id)
        self.fake.clear_log()

        async with self.Session() as db:
            updated = await CameraService(db).set_camera_selected(ms.id, False)
        self.assertFalse(updated.is_selected)
        self.assertNotIn(f"camera_{ms.id}", self.fake.paths)
        self.assertIn(f"camera_{i2v.id}", self.fake.paths)
        self.assertEqual(self.fake.writes(), [("delete", f"camera_{ms.id}")])
        self.assertEqual(row_snapshot(self.sync, i2v.id), i2v_before)
        async with self.Session() as db:
            self.assertEqual(len((await db.execute(select(Alert))).scalars().all()), 1)

        # Re-selecting registers the path again with the same source.
        async with self.Session() as db:
            await CameraService(db).set_camera_selected(ms.id, True)
        self.assertEqual(self.fake.paths[f"camera_{ms.id}"]["source"],
                         "rtsp://msuser:mspass@10.0.0.5:554/live/ms-cam-1")

    async def test_replace_selection(self):
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        self.fake.clear_log()
        async with self.Session() as db:
            await CameraService(db).replace_selection([i2v.id])
        self.assertNotIn(f"camera_{ms.id}", self.fake.paths)
        self.assertIn(f"camera_{i2v.id}", self.fake.paths)
        self.assertEqual(self.fake.writes(), [("delete", f"camera_{ms.id}")])

    # ─── sync ─────────────────────────────────────────────────────────────────

    async def test_sync_from_provider_updates_and_marks_inactive_within_scope(self):
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        legacy_id = await self._add_legacy_i2v()
        i2v_before = row_snapshot(self.sync, i2v.id)
        legacy_before = row_snapshot(self.sync, legacy_id)

        async with self.Session() as db:
            stats = await CameraService(db).sync_from_provider(
                provider_name="milestone",
                provider_cameras=[dict(MS_CAMERA_2)],  # ms-cam-1 vanished from the provider
                config_id=self.ms_cfg_id,
            )
        self.assertEqual(stats["inactive"], 1)
        self.assertEqual(stats["updated"], 0)
        ms_row = row_snapshot(self.sync, ms.id)
        self.assertEqual(ms_row["status"], "inactive")
        self.assertFalse(ms_row["is_connected"])
        self.assertEqual(row_snapshot(self.sync, i2v.id), i2v_before)
        self.assertEqual(row_snapshot(self.sync, legacy_id), legacy_before)
        self.assertIn(str(self.ms_cfg_id), self.redis.store)

    async def test_full_sync_service_reconciles_all_and_removes_stale_camera_paths(self):
        from app.modules.vms.services.sync_service import SyncService

        ms, i2v = await self._select_both()
        legacy_id = await self._add_legacy_i2v()
        self.fake.seed("camera_stale-000", "rtsp://10.9.9.9/x")
        self.fake.seed("other_path", "rtsp://10.9.9.9/y")
        self.fake.clear_log()

        async with self.Session() as db:
            stats = await SyncService(db).sync_cameras()

        self.assertEqual(stats["status"], "success")
        self.assertEqual(stats["configs_synced"], 2)
        self.assertEqual(stats["streams"]["managed_camera_count"], 3)
        self.assertEqual(stats["streams"]["media_mtx_paths_removed"], 1)
        self.assertNotIn("camera_stale-000", self.fake.paths)
        self.assertIn("other_path", self.fake.paths)  # non camera_ paths are never touched
        self.assertEqual(self.fake.touched("other_path"), [])
        self.assertEqual(self.fake.paths[f"camera_{legacy_id}"]["source"],
                         "rtsp://admin:admin@10.0.0.6:8801/legacy-9")
        self.assertEqual(self.fake.paths[f"camera_{ms.id}"]["source"],
                         "rtsp://msuser:mspass@10.0.0.5:554/live/ms-cam-1")
        self.assertEqual(self.fake.paths[f"camera_{i2v.id}"]["source"],
                         "rtsp://admin:admin@10.0.0.6:8801/i2v-7")

    async def test_per_config_reconcile_does_not_touch_other_provider_paths(self):
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        legacy_id = await self._add_legacy_i2v()
        self.fake.clear_log()
        async with self.Session() as db:
            await CameraService(db).reconcile_mediamtx(config_id=self.ms_cfg_id)
        self.assertEqual(self.fake.touched(f"camera_{i2v.id}"), [])
        self.assertEqual(self.fake.touched(f"camera_{legacy_id}"), [])
        self.assertEqual(self.fake.touched(f"camera_{ms.id}"), ["add", "patch"])

    async def test_update_statuses_is_scoped_per_configuration(self):
        from app.modules.vms.services.sync_service import SyncService

        ms, i2v = await self._select_both()
        i2v_before = row_snapshot(self.sync, i2v.id)
        self.ms_provider.statuses = [{"camera_id": "ms-cam-1", "status": "offline", "is_recording": False}]
        async with self.Session() as db:
            stats = await SyncService(db).update_statuses()
        self.assertEqual(stats["updated"], 1)
        self.assertEqual(row_snapshot(self.sync, ms.id)["status"], "offline")
        self.assertEqual(row_snapshot(self.sync, i2v.id), i2v_before)

    # ─── deletion / alerts ────────────────────────────────────────────────────

    async def test_hard_delete_milestone_camera_cascade_and_paths(self):
        from sqlalchemy import func, select
        from app.models import Alert, Asset, SopInstance, SopStepInstance, VMSCamera
        from app.modules.vms.models import VMSCameraEvent
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        async with self.Session() as db:
            asset_id = (await db.execute(select(VMSCamera.asset_id).where(VMSCamera.id == ms.id))).scalar()
            alert = Alert(asset_id=asset_id, alert_name="Intrusion", alert_type="INTRUSION_DETECTED")
            db.add(alert)
            await db.flush()
            sop = SopInstance(alert_id=alert.id)
            db.add(sop)
            await db.flush()
            db.add(SopStepInstance(sop_id=sop.id, step_order=1, title="Verify"))
            db.add(VMSCameraEvent(camera_id=ms.id, event_type="motion_detected", severity="low",
                                  title="Motion", timestamp=datetime.now(timezone.utc)))
            await db.commit()
        i2v_before = row_snapshot(self.sync, i2v.id)
        self.fake.clear_log()

        async with self.Session() as db:
            svc = CameraService(db)
            impact = await svc.get_delete_impact(ms.id)
            self.assertEqual(impact, {"events": 1, "snapshots": 0, "exports": 0, "incidents": 0, "alerts": 1})
            result = await svc.hard_delete_camera(ms.id, actor="tester")
        self.assertEqual(result["camera_id"], str(ms.id))
        async with self.Session() as db:
            count = lambda model: db.execute(select(func.count()).select_from(model))  # noqa: E731
            self.assertEqual((await count(VMSCamera)).scalar(), 1)
            self.assertEqual((await count(Asset)).scalar(), 1)
            self.assertEqual((await count(Alert)).scalar(), 0)
            self.assertEqual((await count(SopInstance)).scalar(), 0)
            self.assertEqual((await count(VMSCameraEvent)).scalar(), 0)
        self.assertEqual(self.fake.writes(), [("delete", f"camera_{ms.id}")])
        self.assertEqual(row_snapshot(self.sync, i2v.id), i2v_before)

    async def test_config_cleanup_removes_only_that_configs_paths(self):
        from app.modules.vms.services.configuration_service import VMSConfigurationService

        ms, i2v = await self._select_both()
        self.fake.clear_log()
        async with self.Session() as db:
            await VMSConfigurationService(db)._cleanup_config_media(self.ms_cfg_id)
        self.assertEqual(self.fake.writes(), [("delete", f"camera_{ms.id}")])
        self.assertIn(f"camera_{i2v.id}", self.fake.paths)

    # ─── listing / serialization ──────────────────────────────────────────────

    async def test_listing_shapes_are_unchanged(self):
        from app.modules.vms.services.camera_service import CameraService

        ms, i2v = await self._select_both()
        async with self.Session() as db:
            svc = CameraService(db)
            managed = await svc.list_managed_cameras()
            cameras = await svc.get_cameras(is_selected=True)
            one = await svc.get_camera(ms.id)
        self.assertEqual(len(managed), 2)
        for row in managed:
            self.assertEqual(set(row), MANAGED_KEYS)
        self.assertEqual({c.provider for c in cameras}, {"milestone", "i2v"})
        for cam in cameras:
            self.assertEqual(set(cam.model_dump()), CAMERA_RESPONSE_KEYS)
        self.assertEqual(set(one.model_dump()), CAMERA_RESPONSE_KEYS)

    # ─── playback API ─────────────────────────────────────────────────────────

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

    async def _client(self):
        import httpx
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=self._app()), base_url="http://test")

    async def test_milestone_live_endpoint_delegates_to_provider(self):
        ms, _i2v = await self._select_both()
        self.fake.clear_log()
        async with await self._client() as client:
            resp = await client.post(f"/api/vms/cameras/{ms.id}/live")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["session_id"], "sess-1")
        self.assertEqual(body["provider"], "milestone")
        self.assertEqual(self.ms_provider.live_calls, ["ms-cam-1"])
        self.assertEqual(self.fake.requests, [])

    async def test_i2v_webrtc_session_returns_whep_without_mediamtx_calls(self):
        _ms, i2v = await self._select_both()
        self.fake.clear_log()
        async with await self._client() as client:
            resp = await client.post(f"/api/vms/cameras/{i2v.id}/stream/webrtc")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["whep_url"], f"{MEDIAMTX_TEST_WEBRTC}/camera_{i2v.id}/whep")
        self.assertEqual(body["camera_id"], str(i2v.id))
        self.assertEqual(self.fake.requests, [])

    async def test_camera_list_endpoint(self):
        await self._select_both()
        async with await self._client() as client:
            resp = await client.get("/api/vms/cameras")
        self.assertEqual(resp.status_code, 200)
        items = resp.json()
        self.assertEqual({i["provider"] for i in items}, {"milestone", "i2v"})
        for item in items:
            self.assertEqual(set(item), CAMERA_RESPONSE_KEYS)

    async def test_unknown_camera_webrtc_is_404(self):
        async with await self._client() as client:
            resp = await client.post(f"/api/vms/cameras/{uuid.uuid4()}/stream/webrtc")
        self.assertEqual(resp.status_code, 404)


if __name__ == "__main__":
    unittest.main()
