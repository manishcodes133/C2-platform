"""Native camera MediaMTX path restore: startup, MediaMTX restart, worker restart.

Restore is add-missing-only: it never patches or removes a path and never acts
on i2V / Milestone paths. Real PostgreSQL (native_camera_test), fake MediaMTX.

Run in its own process:
    python -m unittest tests.test_native_camera_restore -v
"""

from __future__ import annotations

import asyncio
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import native_camera_support  # noqa: E402,F401  (must precede app imports)
import test_native_camera_service as svc  # noqa: E402
from test_native_camera_mediamtx_safety import I2V_SOURCE, MS_SOURCE, MixedFleetBase  # noqa: E402


class RestoreTests(MixedFleetBase):

    async def restore(self):
        from app.modules.vms.services.native_camera_service import restore_native_paths
        return await restore_native_paths(self.Session)

    def existing_untouched(self):
        for name in (self.p_ms, self.p_i2v, self.p_legacy):
            self.assertEqual(self.fake.touched(name), [], name)
        self.assertEqual(self.fake.paths[self.p_ms]["source"], MS_SOURCE)
        self.assertEqual(self.fake.paths[self.p_i2v]["source"], I2V_SOURCE)

    async def test_repeated_startup_is_idempotent(self):
        del self.fake.paths[self.p_n2]
        first = await self.restore()
        self.assertEqual((first["added"], first["present"]), (1, 1))
        self.assertEqual(self.fake.writes(), [("add", self.p_n2)])
        self.fake.clear_log()
        for _ in range(2):
            again = await self.restore()
            self.assertEqual((again["added"], again["present"]), (0, 2))
        self.assertEqual(self.fake.writes(), [])
        self.assertEqual(self.fake.paths[self.p_n2]["source"], self.n2_source)
        self.existing_untouched()

    async def test_mediamtx_restart_restores_native_paths_only(self):
        self.fake.restart()
        stats = await self.restore()
        self.assertEqual(stats["added"], 2)
        self.assertEqual(set(self.fake.paths), {self.p_n1, self.p_n2})   # i2V/Milestone wait for Sync, as before
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(sorted(self.fake.writes()), sorted([("add", self.p_n1), ("add", self.p_n2)]))
        for name in (self.p_ms, self.p_i2v, self.p_legacy):
            self.assertEqual(self.fake.touched(name), [])

    async def test_never_patches_or_deletes(self):
        self.fake.paths[self.p_n1]["source"] = "rtsp://10.9.9.9/foreign"        # ownership mismatch
        self.fake.seed("camera_orphan-native", "rtsp://10.20.1.99/x")          # unknown path
        stats = await self.restore()
        self.assertEqual(stats["conflict"], 1)
        self.assertEqual(self.fake.writes(), [])
        self.assertEqual(self.fake.paths[self.p_n1]["source"], "rtsp://10.9.9.9/foreign")
        self.assertIn("camera_orphan-native", self.fake.paths)

    async def test_undecryptable_camera_skipped_others_restored(self):
        self.fake.restart()
        self.corrupt_password(self.nat1.id)
        stats = await self.restore()
        self.assertEqual((stats["added"], stats["skipped"]), (1, 1))
        self.assertEqual(set(self.fake.paths), {self.p_n2})

    async def test_mediamtx_unreachable_then_recovers(self):
        self.fake.restart()
        self.fake.reachable = False
        stats = await self.restore()
        self.assertEqual(stats["status"], "mediamtx_unavailable")
        self.fake.reachable = True
        stats = await self.restore()
        self.assertEqual(stats["added"], 2)

    async def test_concurrent_restore_and_playback_never_overwrite(self):
        from app.modules.vms.services.native_camera_service import NativeCameraService
        self.fake.restart()

        async def playback():
            async with self.Session() as db:
                return await NativeCameraService(db).ensure_path_by_id(self.nat1.id)

        results = await asyncio.gather(self.restore(), self.restore(), playback(), playback())
        self.assertNotIn("patch", [m for (m, _n) in self.fake.writes()])
        self.assertNotIn("delete", [m for (m, _n) in self.fake.writes()])
        adds_n1 = [w for w in self.fake.writes() if w == ("add", self.p_n1)]
        self.assertGreaterEqual(len(adds_n1), 1)
        self.assertEqual(self.fake.paths[self.p_n1]["source"], self.n1_source)
        self.assertEqual(self.fake.paths[self.p_n2]["source"], self.n2_source)
        self.assertIn(results[2], ("added", "present"))

    async def test_worker_restart(self):
        from app.modules.vms.services.native_camera_service import native_path_restore_loop

        async def run_worker(seconds):
            task = asyncio.create_task(native_path_restore_loop(interval=0.05, session_factory=self.Session))
            await asyncio.sleep(seconds)
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            return task

        self.fake.restart()
        first = await run_worker(0.3)
        self.assertTrue(first.cancelled())
        self.assertEqual(set(self.fake.paths), {self.p_n1, self.p_n2})
        adds_before = len(self.fake.writes())
        second = await run_worker(0.3)                     # worker restarted
        self.assertTrue(second.cancelled())
        self.assertEqual(len(self.fake.writes()), adds_before)   # nothing new written
        self.assertEqual(adds_before, 2)
        self.existing_untouched_after_restart()

    def existing_untouched_after_restart(self):
        for name in (self.p_ms, self.p_i2v, self.p_legacy):
            self.assertEqual(self.fake.touched(name), [])

    async def test_streaming_state_recorded_without_camera_connections(self):
        self.probe.reset_mock()          # setUp's camera creation probed; restore must not
        self.fake.ready.add(self.p_n1)
        stats = await self.restore()
        self.assertEqual(stats["streaming"], 1)
        row = native_camera_support.row_snapshot(self.sync, self.nat1.id)
        self.assertEqual(row["extra_data"]["native"]["connection_state"], "streaming")
        self.fake.ready.clear()
        await self.restore()
        row = native_camera_support.row_snapshot(self.sync, self.nat1.id)
        self.assertEqual(row["extra_data"]["native"]["connection_state"], "connected")
        self.assertEqual(self.fake.writes(), [])
        self.probe.assert_not_called()   # restore never opens RTSP connections to cameras


class RestoreOnUnmigratedDatabaseTests(svc.NativeCameraTestBase):
    MIGRATED = False

    async def test_restore_is_a_noop_without_migration(self):
        from app.modules.vms.services.native_camera_service import restore_native_paths
        self.fake.seed("camera_x", "rtsp://10.0.0.5/x")
        stats = await restore_native_paths(self.Session)
        self.assertEqual(stats, {"status": "schema_not_ready"})
        self.assertEqual(self.fake.requests, [])


if __name__ == "__main__":
    unittest.main()
