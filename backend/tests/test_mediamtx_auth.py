"""MediaMTX control-API and WHEP authorization regression tests (no DB, no network)."""
import os
import tempfile
import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException

from app.modules.vms.config import MediaMTXConfig
from app.modules.vms.services.mediamtx_manager import MediaMTXManager
from app.modules.vms.api.media_security import MediaAuthorization, media_authorize

SECRET = "s" * 48


def _manager():
    return MediaMTXManager(MediaMTXConfig(api_url="http://mediamtx.test", enabled=True, auto_register=True))


async def _client_with(manager, handler):
    client = await manager._get_client()
    client._transport = httpx.MockTransport(handler)
    return client


class TestMediaMTXManagerAuth(unittest.IsolatedAsyncioTestCase):
    async def test_api_requests_use_c2_api_basic_auth_from_secret(self):
        seen = {}

        def handler(request):
            seen["auth"] = request.headers.get("authorization")
            return httpx.Response(200, json={"items": []})

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            await manager.list_paths()
        self.assertEqual(seen["auth"], httpx.BasicAuth("c2-api", SECRET)._auth_header)
        await manager.close()

    async def test_add_path_401_returns_false_and_logs_hint_without_secret(self):
        def handler(request):
            return httpx.Response(401, json={"status": "error", "error": "authentication error"})

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            with self.assertLogs("app.modules.vms.services.mediamtx_manager", level="ERROR") as logs:
                ok = await manager.add_path("camera_x", "rtsp://user:pw@10.0.0.1:554/1")
        self.assertFalse(ok)
        text = "\n".join(logs.output)
        self.assertIn("rejected credentials during add_path camera_x", text)
        self.assertNotIn(SECRET, text)
        self.assertNotIn("user:pw", text)
        await manager.close()

    async def test_add_path_registers_source_on_success(self):
        seen = {}

        def handler(request):
            seen["path"] = request.url.path
            seen["body"] = request.read()
            return httpx.Response(200)

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            ok = await manager.add_path("camera_x", "rtsptcp://10.0.0.1:554/1")
        self.assertTrue(ok)
        self.assertEqual(seen["path"], "/v3/config/paths/add/camera_x")
        self.assertIn(b'"source":"rtsp://10.0.0.1:554/1"', seen["body"].replace(b" ", b""))
        await manager.close()

    async def test_missing_secret_is_reported(self):
        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": ""}):
            manager = _manager()
            with self.assertLogs("app.modules.vms.services.mediamtx_manager", level="ERROR") as logs:
                await manager._get_client()
        self.assertIn("MEDIAMTX_API_SECRET is missing", "\n".join(logs.output))
        await manager.close()

    async def test_list_paths_returns_paths_on_success(self):
        def handler(request):
            return httpx.Response(200, json={"items": [
                {"name": "camera_x", "source": {"type": "rtspSource"}, "ready": True, "readers": [], "bytesReceived": 10},
            ]})

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            paths = await manager.list_paths()
        self.assertEqual([p.name for p in paths], ["camera_x"])
        self.assertTrue(paths[0].ready)
        await manager.close()

    async def test_list_paths_401_returns_empty_and_logs_hint(self):
        def handler(request):
            return httpx.Response(401, json={"status": "error", "error": "authentication error"})

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            with self.assertLogs("app.modules.vms.services.mediamtx_manager", level="ERROR") as logs:
                paths = await manager.list_paths()
        self.assertEqual(paths, [])
        self.assertIn("rejected credentials during list_paths", "\n".join(logs.output))
        self.assertNotIn(SECRET, "\n".join(logs.output))
        await manager.close()

    async def test_mediamtx_unreachable_fails_gracefully(self):
        def handler(request):
            raise httpx.ConnectError("connection refused", request=request)

        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            manager = _manager()
            await _client_with(manager, handler)
            self.assertFalse(await manager.add_path("camera_x", "rtsp://10.0.0.1:554/1"))
            self.assertEqual(await manager.list_paths(), [])
        await manager.close()

    async def test_secret_file_is_used_for_auth_without_false_warning(self):
        fd, path = tempfile.mkstemp()
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(SECRET + "\n")
            seen = {}

            def handler(request):
                seen["auth"] = request.headers.get("authorization")
                return httpx.Response(200, json={"items": []})

            with patch.dict(os.environ, {"MEDIAMTX_API_SECRET_FILE": path, "MEDIAMTX_API_SECRET": ""}):
                manager = _manager()
                with self.assertNoLogs("app.modules.vms.services.mediamtx_manager", level="ERROR"):
                    await _client_with(manager, handler)
                await manager.list_paths()
            self.assertEqual(seen["auth"], httpx.BasicAuth("c2-api", SECRET)._auth_header)
            await manager.close()
        finally:
            os.unlink(path)


class TestMediaAuthorizeEndpoint(unittest.IsolatedAsyncioTestCase):
    async def _authorize(self, **fields):
        return await media_authorize(MediaAuthorization(**fields))

    async def test_api_action_accepts_only_c2_api_with_secret(self):
        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            self.assertEqual(await self._authorize(action="api", user="c2-api", password=SECRET), {"authorized": True})
            for user, password in (("c2-api", "x" * 48), ("admin", SECRET), ("c2-api", ""), ("admin", "password")):
                with self.assertRaises(HTTPException) as ctx:
                    await self._authorize(action="api", user=user, password=password)
                self.assertEqual(ctx.exception.status_code, 401)

    async def test_api_action_rejected_when_secret_unset_or_short(self):
        for configured in ("", "short-secret"):
            with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": configured}):
                with self.assertRaises(HTTPException) as ctx:
                    await self._authorize(action="api", user="c2-api", password=configured)
                self.assertEqual(ctx.exception.status_code, 401)

    async def test_misconfigured_secret_logs_cause_without_leaking(self):
        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": "short-secret"}):
            with self.assertLogs("app.modules.vms.api.media_security", level="ERROR") as logs:
                with self.assertRaises(HTTPException) as ctx:
                    await self._authorize(action="api", user="c2-api", password="short-secret")
        self.assertEqual(ctx.exception.status_code, 401)
        text = "\n".join(logs.output)
        self.assertIn("MEDIAMTX_API_SECRET is missing or shorter than 32", text)
        self.assertNotIn("short-secret", text)

    async def test_wrong_credentials_do_not_log_misconfiguration(self):
        with patch.dict(os.environ, {"MEDIAMTX_API_SECRET": SECRET}):
            with self.assertNoLogs("app.modules.vms.api.media_security", level="ERROR"):
                with self.assertRaises(HTTPException) as ctx:
                    await self._authorize(action="api", user="c2-api", password="x" * 48)
        self.assertEqual(ctx.exception.status_code, 401)

    async def test_only_webrtc_reads_are_delegated_to_session_checks(self):
        for fields in ({"action": "publish", "protocol": "webrtc"}, {"action": "read", "protocol": "rtsp"},
                       {"action": "read", "protocol": "hls"}):
            with self.assertRaises(HTTPException) as ctx:
                await self._authorize(path="camera_x", token="t", **fields)
            self.assertEqual(ctx.exception.status_code, 403)

    async def test_whep_read_with_invalid_token_is_unauthorized(self):
        with self.assertRaises(HTTPException) as ctx:
            await self._authorize(action="read", protocol="webrtc", path="camera_x", token="abc.def.ghi",
                                  id="00000000-0000-0000-0000-000000000001")
        self.assertEqual(ctx.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
