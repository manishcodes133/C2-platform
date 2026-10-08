"""
Unit and Integration Tests for Admin and Operator Authentication Flow
====================================================================
Validates:
1. Admin login with valid credentials ('admin' / 'password') -> 200, JWT token, role 'ADMIN', permissions.
2. Case-insensitivity ('Admin', 'ADMIN') and whitespace trimming ('  admin  ').
3. Email login ('admin@c2.local', 'ADMIN@C2.LOCAL').
4. Invalid password -> 401 'Invalid credentials' (no 500 error).
5. Non-existent username -> 401 'Invalid credentials' (order of checks prevents AttributeError 500).
6. Operator login continues to function properly -> 200, role 'OPERATOR'.
7. RBAC authorization: Admin token allows access to /users/ (200).
8. RBAC authorization: Operator token is forbidden on /users/ (403).
9. Invalid or malformed token rejected on protected routes (401).
10. Inactive user rejected (401).
"""

import unittest
import uuid
import httpx

import app.modules.vms.models  # Register all models for SQLAlchemy mappers
from app.main import app
from app.database import engine, SessionLocal
from app.models import User, Role
from app.core.security import hash_password


class TestAuthAdminFlow(unittest.IsolatedAsyncioTestCase):
    """Integration test suite for authentication and role-based access."""

    async def asyncSetUp(self):
        await engine.dispose()
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()
        await engine.dispose()

    async def test_01_admin_login_success(self):
        """Valid admin credentials return 200, JWT token, role 'ADMIN', and permissions."""
        res = await self.client.post("/auth/login", json={
            "username": "admin",
            "password": "password"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("token", data)
        self.assertEqual(data.get("role"), "ADMIN")
        self.assertIsInstance(data.get("permissions"), list)
        self.assertGreater(len(data.get("permissions")), 0)

    async def test_02_admin_login_case_insensitivity_and_whitespace(self):
        """Login should succeed with different casings and surrounding whitespace."""
        for username_variant in ["Admin", "ADMIN", "  admin  ", " Admin "]:
            with self.subTest(username=username_variant):
                res = await self.client.post("/auth/login", json={
                    "username": username_variant,
                    "password": "password"
                })
                self.assertEqual(res.status_code, 200, f"Failed for variant: {username_variant}")
                self.assertEqual(res.json().get("role"), "ADMIN")

    async def test_03_admin_login_by_email(self):
        """Login should succeed when providing admin email instead of username."""
        for email_variant in ["admin@c2.local", "ADMIN@C2.LOCAL", "  admin@c2.local  "]:
            with self.subTest(email=email_variant):
                res = await self.client.post("/auth/login", json={
                    "username": email_variant,
                    "password": "password"
                })
                self.assertEqual(res.status_code, 200, f"Failed for email: {email_variant}")
                self.assertEqual(res.json().get("role"), "ADMIN")

    async def test_04_admin_login_invalid_password(self):
        """Invalid password returns 401 Invalid credentials, not 500."""
        res = await self.client.post("/auth/login", json={
            "username": "admin",
            "password": "wrongpassword123"
        })
        self.assertEqual(res.status_code, 401)
        self.assertIn("Invalid credentials", res.json().get("detail", ""))

    async def test_05_unknown_user_returns_401_no_crash(self):
        """Unknown username must return 401 (not 500 AttributeError: 'NoneType' object has no attribute 'is_active')."""
        res = await self.client.post("/auth/login", json={
            "username": "totally_nonexistent_user_xyz_9999",
            "password": "password"
        })
        self.assertEqual(res.status_code, 401)
        self.assertIn("Invalid credentials", res.json().get("detail", ""))

    async def test_06_operator_login_unaffected(self):
        """Operator login continues to work as expected."""
        res = await self.client.post("/auth/login", json={
            "username": "operator",
            "password": "password"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("token", data)
        self.assertEqual(data.get("role"), "OPERATOR")

    async def test_07_admin_access_to_protected_admin_endpoint(self):
        """Admin token must grant access to admin-only endpoint /users/."""
        # 1. Login as admin
        login_res = await self.client.post("/auth/login", json={
            "username": "admin",
            "password": "password"
        })
        self.assertEqual(login_res.status_code, 200)
        token = login_res.json()["token"]

        # 2. Access /users/
        users_res = await self.client.get(
            "/users/",
            headers={"Authorization": f"Bearer {token}"}
        )
        self.assertEqual(users_res.status_code, 200)
        users = users_res.json()
        self.assertIsInstance(users, list)
        usernames = [u.get("username") for u in users]
        self.assertIn("admin", usernames)
        self.assertIn("operator", usernames)

    async def test_08_operator_forbidden_from_admin_endpoint(self):
        """Operator token must receive 403 Forbidden when accessing /users/."""
        # 1. Login as operator
        login_res = await self.client.post("/auth/login", json={
            "username": "operator",
            "password": "password"
        })
        self.assertEqual(login_res.status_code, 200)
        token = login_res.json()["token"]

        # 2. Attempt to access /users/
        users_res = await self.client.get(
            "/users/",
            headers={"Authorization": f"Bearer {token}"}
        )
        self.assertEqual(users_res.status_code, 403)
        self.assertIn("Forbidden", users_res.json().get("detail", ""))

    async def test_09_invalid_token_rejected(self):
        """Protected endpoint rejects invalid/tampered token with 401."""
        res = await self.client.get(
            "/users/",
            headers={"Authorization": "Bearer not.a.valid.jwt.token"}
        )
        self.assertEqual(res.status_code, 401)

    async def test_10_inactive_user_rejected(self):
        """Inactive user receives 401 User is inactive or does not exist."""
        session = SessionLocal()
        temp_username = f"inactive_test_{uuid.uuid4().hex[:8]}"
        try:
            # Create inactive user
            user = User(
                username=temp_username,
                email=f"{temp_username}@c2.local",
                hashed_password=hash_password("password"),
                role_id=2,  # OPERATOR
                is_active=False
            )
            session.add(user)
            session.commit()

            # Attempt login
            res = await self.client.post("/auth/login", json={
                "username": temp_username,
                "password": "password"
            })
            self.assertEqual(res.status_code, 401)
            self.assertIn("inactive", res.json().get("detail", "").lower())
        finally:
            session.query(User).filter_by(username=temp_username).delete()
            session.commit()
            session.close()


if __name__ == "__main__":
    unittest.main()
