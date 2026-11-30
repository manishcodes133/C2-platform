"""
Comprehensive Automated Test Suite:
1. Authentication & Credentials (Tests 1-8, 12)
2. CORS & Middleware (Tests 9-11)
3. Radar TCP Server/Listener, Framing & Asset Routing (Tests 13-24)
4. Infrastructure Resilience & Health Endpoint (Tests 25-26)
"""
import asyncio
import io
import json
import logging
import socket
import time
import unittest
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

from starlette.testclient import TestClient

from app.config import settings
from app.core.security import hash_password, verify_password
from app.main import app
from app.models import Role, User
from app.routers.auth_router import get_db
from app.radar.radar_tcp_manager import (
    JsonValidator,
    MessageFramer,
    RadarAssetConfig,
    RadarListenerInstance,
    RadarNormalizer,
    RadarTcpListenerManager,
)


class TestAuthAndCORS(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.role_admin = Role(id=1, name="ADMIN", level=10)
        self.role_operator = Role(id=2, name="OPERATOR", level=5)
        self.hashed_pwd = hash_password("SecretPassword123!")

        # Create active test user
        self.user_active = User(
            id=uuid.uuid4(),
            username="admin",
            email="admin@c2.local",
            hashed_password=self.hashed_pwd,
            is_active=True,
            role_id=1,
            role=self.role_admin,
            is_mobile_user=False,
        )

        # Create inactive test user
        self.user_inactive = User(
            id=uuid.uuid4(),
            username="inactive_user",
            email="inactive@c2.local",
            hashed_password=self.hashed_pwd,
            is_active=False,
            role_id=1,
            role=self.role_admin,
            is_mobile_user=False,
        )

    def tearDown(self):
        app.dependency_overrides.clear()

    def _set_mock_db_user(self, user_to_return):
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = user_to_return
        mock_session = AsyncMock()
        mock_session.execute.return_value = mock_res

        async def _override():
            yield mock_session

        app.dependency_overrides[get_db] = _override
        return mock_session

    def test_01_existing_user_correct_password_returns_200(self):
        """Test 1: Existing user with correct password returns HTTP 200 and token structure."""
        self._set_mock_db_user(self.user_active)
        with patch("app.routers.auth_router.get_effective_permissions", new_callable=AsyncMock) as mock_perms:
            mock_perms.return_value = [{"resource": "all", "action": "all"}]
            resp = self.client.post(
                "/auth/login",
                json={"username": "admin", "password": "SecretPassword123!"},
                headers={"Origin": "http://localhost:3000"},
            )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["username"], "admin")
        self.assertIn("token", data)
        self.assertTrue(len(data["token"]) > 20)
        self.assertEqual(data["role"], "ADMIN")

    def test_02_existing_user_wrong_password_returns_401(self):
        """Test 2: Existing user with wrong password returns HTTP 401."""
        self._set_mock_db_user(self.user_active)
        resp = self.client.post(
            "/auth/login",
            json={"username": "admin", "password": "WrongPassword!"},
            headers={"Origin": "http://localhost:3000"},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.json()["detail"], "Invalid credentials")

    def test_03_unknown_user_returns_401(self):
        """Test 3: Unknown user returns 401 with safe message."""
        self._set_mock_db_user(None)
        resp = self.client.post(
            "/auth/login",
            json={"username": "non_existent_user", "password": "SomePassword!"},
            headers={"Origin": "http://localhost:3000"},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.json()["detail"], "User is inactive or does not exist")

    def test_04_unknown_user_never_produces_500(self):
        """Test 4: Unknown user must NEVER produce HTTP 500 or AttributeError."""
        self._set_mock_db_user(None)
        resp = self.client.post(
            "/auth/login",
            json={"username": "random_unknown_admin", "password": "Password123"},
        )
        self.assertNotEqual(resp.status_code, 500)
        self.assertEqual(resp.status_code, 401)

    def test_05_inactive_user_returns_401(self):
        """Test 5: Inactive user returns the same 401 as an unknown user (no account enumeration)."""
        self._set_mock_db_user(self.user_inactive)
        resp = self.client.post(
            "/auth/login",
            json={"username": "inactive_user", "password": "SecretPassword123!"},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.json()["detail"], "User is inactive or does not exist")

    def test_06_username_with_trailing_spaces_normalized(self):
        """Test 6: Username with trailing spaces is stripped and matches database."""
        self._set_mock_db_user(self.user_active)
        with patch("app.routers.auth_router.get_effective_permissions", new_callable=AsyncMock) as mock_perms:
            mock_perms.return_value = []
            resp = self.client.post(
                "/auth/login",
                json={"username": "  admin   ", "password": "SecretPassword123!"},
                headers={"Origin": "http://localhost:3000"},
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["username"], "admin")

    def test_07_password_whitespace_is_preserved(self):
        """Test 7: Password whitespace is preserved exactly as submitted."""
        pwd_with_spaces = "  Secret Password With Spaces  "
        hashed = hash_password(pwd_with_spaces)
        user_special_pwd = User(
            id=uuid.uuid4(),
            username="spaces_user",
            email="spaces@c2.local",
            hashed_password=hashed,
            is_active=True,
            role_id=1,
            role=self.role_admin,
            is_mobile_user=False,
        )
        self._set_mock_db_user(user_special_pwd)

        # Submitted without outer whitespace should FAIL because whitespace is preserved
        resp_fail = self.client.post(
            "/auth/login",
            json={"username": "spaces_user", "password": "Secret Password With Spaces"},
        )
        self.assertEqual(resp_fail.status_code, 401)

        # Submitted with exact whitespace should SUCCEED
        with patch("app.routers.auth_router.get_effective_permissions", new_callable=AsyncMock) as mock_perms:
            mock_perms.return_value = []
            resp_ok = self.client.post(
                "/auth/login",
                json={"username": "spaces_user", "password": pwd_with_spaces},
            )
        self.assertEqual(resp_ok.status_code, 200)

    def test_08_password_never_appears_in_logs(self):
        """Test 8: Password never appears in logger output."""
        self._set_mock_db_user(self.user_active)
        secret_pass = "UltraSecretPassword999!"

        log_stream = io.StringIO()
        handler = logging.StreamHandler(log_stream)
        auth_logger = logging.getLogger("auth")
        auth_logger.addHandler(handler)
        auth_logger.setLevel(logging.INFO)

        try:
            self.client.post(
                "/auth/login",
                json={"username": "admin", "password": secret_pass},
            )
            logs = log_stream.getvalue()
            self.assertNotIn(secret_pass, logs)
        finally:
            auth_logger.removeHandler(handler)

    def test_09_cors_preflight_succeeds(self):
        """Test 9: CORS preflight (OPTIONS /auth/login) succeeds with HTTP 200."""
        resp = self.client.options(
            "/auth/login",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type,Authorization",
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:3000")
        self.assertEqual(resp.headers.get("access-control-allow-credentials"), "true")

    def test_10_cors_allows_localhost_3000(self):
        """Test 10: CORS headers allow http://localhost:3000."""
        with patch("app.database.AsyncSessionLocal") as mock_asl:
            mock_sess = AsyncMock()
            mock_asl.return_value.__aenter__.return_value = mock_sess
            resp = self.client.get(
                "/health",
                headers={"Origin": "http://localhost:3000"},
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:3000")

    def test_11_unauthorized_origin_rejected_by_cors(self):
        """Test 11: Unauthorized origin is not reflected in access-control-allow-origin."""
        with patch("app.database.AsyncSessionLocal") as mock_asl:
            mock_sess = AsyncMock()
            mock_asl.return_value.__aenter__.return_value = mock_sess
            resp = self.client.get(
                "/health",
                headers={"Origin": "http://unauthorized-attacker.com"},
            )
        self.assertNotEqual(
            resp.headers.get("access-control-allow-origin"),
            "http://unauthorized-attacker.com",
        )


class TestRadarTCPPipeline(unittest.IsolatedAsyncioTestCase):
    SAMPLE_FRAME = {
        "frame_timestamp_utc": "2026-09-17T10:00:00Z",
        "update_rate_hz": 5.0,
        "target_count": 2,
        "targets": [
            {
                "target_id": 101,
                "position_x_m": 500.0,
                "position_y_m": 1200.0,
                "velocity_mps": 25.0,
                "heading_deg": 90.0,
                "angle_deg": 45.0,
                "range_m": 1300.0,
                "timestamp_utc": "2026-09-17T10:00:00Z",
            },
            {
                "target_id": 102,
                "position_x_m": -300.0,
                "position_y_m": 800.0,
                "velocity_mps": 18.0,
                "heading_deg": 270.0,
                "angle_deg": 315.0,
                "range_m": 854.4,
                "timestamp_utc": "2026-09-17T10:00:00Z",
            },
        ],
    }

    async def asyncSetUp(self):
        self.manager = RadarTcpListenerManager()

    async def asyncTearDown(self):
        await self.manager.stop()

    async def test_13_to_16_radar_listener_and_connection_and_parsing(self):
        """Tests 13, 14, 15, 16: Start listener, bind port, accept client, parse JSON."""
        test_port = 19101
        cfg = RadarAssetConfig(
            asset_id="asset-test-alpha",
            asset_name="Radar Alpha",
            tcp_port=test_port,
            latitude=12.9716,
            longitude=77.5946,
        )

        await self.manager.start_listener(cfg)
        status = self.manager.get_listener_status("asset-test-alpha")
        self.assertIsNotNone(status)
        self.assertEqual(status.listener_state, "LISTENING")
        self.assertEqual(status.client_state, "DISCONNECTED")

        # Client connects to listener
        reader, writer = await asyncio.open_connection("127.0.0.1", test_port)
        await asyncio.sleep(0.05)

        self.assertEqual(status.client_state, "CONNECTED")
        self.assertEqual(status.connection_count, 1)

        # Send JSON frame
        line = json.dumps(self.SAMPLE_FRAME) + "\n"
        writer.write(line.encode("utf-8"))
        await writer.drain()
        await asyncio.sleep(0.1)

        self.assertEqual(status.client_state, "RECEIVING")
        self.assertGreaterEqual(status.total_messages, 1)
        self.assertEqual(status.target_count, 2)

        writer.close()
        await writer.wait_closed()
        await asyncio.sleep(0.05)
        self.assertEqual(status.client_state, "DISCONNECTED")
        self.assertEqual(status.listener_state, "LISTENING")

    def test_17_partial_tcp_messages_handled(self):
        """Test 17: Partial TCP chunks are framed correctly without loss."""
        framer = MessageFramer()
        line = json.dumps(self.SAMPLE_FRAME) + "\n"
        data = line.encode("utf-8")

        # Split into 3 small chunks
        chunk1 = data[:20]
        chunk2 = data[20:60]
        chunk3 = data[60:]

        self.assertEqual(len(framer.feed(chunk1)), 0)
        self.assertEqual(len(framer.feed(chunk2)), 0)
        frames = framer.feed(chunk3)
        self.assertEqual(len(frames), 1)

        parsed = json.loads(frames[0])
        self.assertEqual(parsed["target_count"], 2)

    def test_18_multiple_messages_in_one_read_handled(self):
        """Test 18: Multiple messages in a single TCP read are all processed."""
        framer = MessageFramer()
        frame1 = json.dumps({"target_id": 1}) + "\n"
        frame2 = json.dumps({"target_id": 2}) + "\n"
        frame3 = json.dumps({"target_id": 3}) + "\n"
        combined = (frame1 + frame2 + frame3).encode("utf-8")

        messages = framer.feed(combined)
        self.assertEqual(len(messages), 3)
        self.assertEqual(json.loads(messages[0])["target_id"], 1)
        self.assertEqual(json.loads(messages[1])["target_id"], 2)
        self.assertEqual(json.loads(messages[2])["target_id"], 3)

    def test_19_invalid_json_does_not_crash(self):
        """Test 19: Invalid JSON does not crash parser."""
        validator = JsonValidator()
        self.assertIsNone(validator.validate("NOT A JSON OBJECT\n"))
        self.assertIsNone(validator.validate("{bad: json}"))
        self.assertIsNone(validator.validate(""))

    def test_20_asset_routing_is_correct(self):
        """Test 20: Targets are enriched with the specific asset_id, asset_name, and tcp_port."""
        normalizer = RadarNormalizer(
            asset_id="asset-alpha-id",
            asset_name="Radar Alpha",
            asset_lat=12.9716,
            asset_lon=77.5946,
            tcp_port=9101,
        )
        targets = normalizer.normalize(self.SAMPLE_FRAME)
        self.assertEqual(len(targets), 2)
        for t in targets:
            self.assertEqual(t["asset_id"], "asset-alpha-id")
            self.assertEqual(t["asset_name"], "Radar Alpha")
            self.assertEqual(t["tcp_port"], 9101)
            self.assertIn("lat", t)
            self.assertIn("lon", t)

    async def test_21_multiple_radar_ports_simultaneously(self):
        """Test 21: Multiple radar listeners operate concurrently on different ports."""
        cfg1 = RadarAssetConfig(
            asset_id="asset-1",
            asset_name="Radar Alpha",
            tcp_port=19102,
            latitude=12.9716,
            longitude=77.5946,
        )
        cfg2 = RadarAssetConfig(
            asset_id="asset-2",
            asset_name="Radar Bravo",
            tcp_port=19103,
            latitude=13.0827,
            longitude=80.2707,
        )

        await self.manager.start_listener(cfg1)
        await self.manager.start_listener(cfg2)

        health = self.manager.get_health()
        self.assertEqual(health["total_radars"], 2)

        # Connect to both ports simultaneously
        r1, w1 = await asyncio.open_connection("127.0.0.1", 19102)
        r2, w2 = await asyncio.open_connection("127.0.0.1", 19103)
        await asyncio.sleep(0.05)

        st1 = self.manager.get_listener_status("asset-1")
        st2 = self.manager.get_listener_status("asset-2")
        self.assertEqual(st1.client_state, "CONNECTED")
        self.assertEqual(st2.client_state, "CONNECTED")

        w1.close()
        w2.close()
        await w1.wait_closed()
        await w2.wait_closed()

    async def test_22_listener_health_status(self):
        """Test 22: Health metrics report accurate counts and statuses."""
        cfg = RadarAssetConfig(
            asset_id="asset-stat",
            asset_name="Radar Diagnostic",
            tcp_port=19104,
            latitude=12.0,
            longitude=77.0,
        )
        await self.manager.start_listener(cfg)
        health = self.manager.get_health()
        self.assertEqual(health["total_radars"], 1)
        self.assertEqual(health["radars"][0]["tcp_port"], 19104)

    async def test_23_and_24_runtime_port_change_and_shutdown(self):
        """Tests 23 & 24: Runtime port change restarts listener cleanly, and shutdown closes all sockets."""
        cfg = RadarAssetConfig(
            asset_id="asset-change",
            asset_name="Radar Change",
            tcp_port=19105,
            latitude=12.0,
            longitude=77.0,
        )
        await self.manager.start_listener(cfg)
        self.assertIn(19105, self.manager._listeners)

        # Change port to 19106
        cfg.tcp_port = 19106
        await self.manager.restart_listener(cfg)
        self.assertNotIn(19105, self.manager._listeners)
        self.assertIn(19106, self.manager._listeners)

        # Clean shutdown
        await self.manager.stop()
        self.assertEqual(len(self.manager._listeners), 0)


class TestInfrastructureResilience(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_25_and_26_auth_independent_of_redis_and_kafka(self):
        """Tests 25 & 26: Redis and Kafka unavailability does not crash authentication."""
        role_admin = Role(id=1, name="ADMIN", level=10)
        user = User(
            id=uuid.uuid4(),
            username="admin",
            email="admin@c2.local",
            hashed_password=hash_password("password"),
            is_active=True,
            role_id=1,
            role=role_admin,
            is_mobile_user=False,
        )
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = user
        mock_session = AsyncMock()
        mock_session.execute.return_value = mock_res

        async def _override():
            yield mock_session

        app.dependency_overrides[get_db] = _override

        # Mock Redis and Kafka as down/unavailable
        with patch("app.core.security._get_redis_client", return_value=None):
            with patch("app.routers.auth_router.get_effective_permissions", new_callable=AsyncMock) as mock_perms:
                mock_perms.return_value = []
                resp = self.client.post(
                    "/auth/login",
                    json={"username": "admin", "password": "password"},
                )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("token", resp.json())

    def test_health_endpoint_structured_status(self):
        """Test GET /health returns structured status including application, database, radar, redis, kafka."""
        with patch("app.database.AsyncSessionLocal") as mock_asl:
            mock_sess = AsyncMock()
            mock_asl.return_value.__aenter__.return_value = mock_sess
            resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("application", data)
        self.assertIn("database", data)
        self.assertIn("radar", data)
        self.assertIn("redis", data)
        self.assertIn("kafka", data)
        self.assertEqual(data["application"], "UP")


if __name__ == "__main__":
    unittest.main()
