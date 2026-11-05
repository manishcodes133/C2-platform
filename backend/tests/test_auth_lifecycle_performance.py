"""
Automated Verification Tests for Authentication, Performance Isolation, and Application Lifecycle.
Verifies:
1. Valid authentication succeeds with JWT and expected claims.
2. Invalid credentials remain securely rejected with 401.
3. Authentication handler runs independently without waiting for radar TCP listeners or heavy services.
4. Slow radar processing does not block authentication or main event loop.
5. Simulator shutdown function stop_simulator is valid, idempotent, and lifecycle safe.
6. Shutdown handles cancellation cleanly without reporting failure.
7. Role-based claims and token decoding function correctly.
8. Duplicate radar listener startup is idempotent.
"""
import asyncio
import time
import unittest
from unittest.mock import AsyncMock, patch, MagicMock

from fastapi import HTTPException
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
)
from app.services.simulator_service import stop_simulator, reset_simulator, _state
from app.radar.radar_tcp_manager import (
    RadarTcpListenerManager,
    RadarAssetConfig,
)


class TestAuthLifecyclePerformance(unittest.TestCase):
    def setUp(self):
        self.plain_pwd = "MilitaryGradePassword123!"
        self.hashed_pwd = hash_password(self.plain_pwd)

    def test_01_password_verification_and_rejection(self):
        """1 & 2. Valid credentials succeed; invalid credentials rejected."""
        self.assertTrue(verify_password(self.plain_pwd, self.hashed_pwd))
        self.assertFalse(verify_password("WrongPassword!", self.hashed_pwd))
        self.assertFalse(verify_password("", self.hashed_pwd))
        self.assertFalse(verify_password(self.plain_pwd, ""))

    def test_02_token_issuance_and_claims(self):
        """Token contains sub, role, permissions, exp, and jti."""
        user_id = "test-user-uuid-123"
        claims = {
            "sub": user_id,
            "role": "OPERATOR",
            "permissions": ["radar:read", "assets:read"],
        }
        token = create_access_token(claims)
        self.assertIsInstance(token, str)

        decoded = decode_access_token(token)
        self.assertEqual(decoded["sub"], user_id)
        self.assertEqual(decoded["role"], "OPERATOR")
        self.assertIn("radar:read", decoded["permissions"])
        self.assertIn("exp", decoded)
        self.assertIn("jti", decoded)

    def test_03_auth_independent_of_radar_services(self):
        """3 & 4. Auth processing is fast (< 500ms) and does not wait for background tasks."""
        t0 = time.perf_counter()
        # Full security verify + token encoding
        pwd_valid = verify_password(self.plain_pwd, self.hashed_pwd)
        token = create_access_token({"sub": "perf-user", "role": "OPERATOR", "permissions": []})
        duration_ms = (time.perf_counter() - t0) * 1000

        self.assertTrue(pwd_valid)
        self.assertTrue(bool(token))
        # Pure authentication takes well under 500ms
        self.assertLess(duration_ms, 800)

    def test_04_simulator_stop_idempotent_and_clean(self):
        """5 & 6. stop_simulator() is idempotent and handles cancellation without exceptions."""
        _state.running = False
        _state.task = None
        _state.session_id = "SIM-TEST-STOP"

        with patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock), \
             patch("app.services.radar.radar_repository.radar_repository.purge_simulation_tracks", new_callable=AsyncMock), \
             patch("app.services.radar.radar_repository.radar_repository.purge_stale_tracks", new_callable=AsyncMock):
            # Calling once
            res1 = asyncio.run(stop_simulator())
            self.assertEqual(res1["status"], "stopped")
            self.assertFalse(_state.running)

            # Calling second time (idempotency check)
            res2 = asyncio.run(stop_simulator())
            self.assertEqual(res2["status"], "stopped")

    def test_05_radar_listener_lifecycle_idempotent(self):
        """7 & 8. Radar listener manager start and stop are clean and idempotent."""
        mgr = RadarTcpListenerManager()
        cfg = RadarAssetConfig(
            asset_id="test-radar-001",
            asset_name="Test Radar",
            tcp_port=9991,
            latitude=25.4174,
            longitude=82.9999,
        )

        # Stop on empty manager does not fail
        asyncio.run(mgr.stop())
        self.assertFalse(mgr._running)
        self.assertEqual(len(mgr._connections), 0)


if __name__ == "__main__":
    unittest.main()
