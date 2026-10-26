"""Roles / permissions / users admin endpoints: 401 unauthenticated, 403 for a
non-admin, works for an admin, and each change leaves an audit entry.

Run from backend/:  python -m unittest tests.test_roles_users_auth
"""

import unittest
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app.audit import writer
from app.audit.middleware import AuditMiddleware
from app.core.security import create_access_token
from app.routers import permissions_router, roles_router, users_router

ADMIN = uuid.uuid4()
UID = uuid.uuid4()


def _auth(user_id, role) -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


class TestAdminEndpoints(unittest.TestCase):
    def setUp(self):
        self.entries: list[dict] = []
        for p in (patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True),):
            p.start()
            self.addCleanup(p.stop)

        self.m = {
            "create_role": AsyncMock(return_value=SimpleNamespace(id=5, name="ops", level=2)),
            "update_role": AsyncMock(return_value=SimpleNamespace(id=5, name="ops2", level=3)),
            "delete_role": AsyncMock(),
            "assign": AsyncMock(),
            "remove": AsyncMock(),
            "inherit": AsyncMock(),
            "workflow": AsyncMock(return_value={"status": "ok"}),
            "create_user": AsyncMock(return_value=SimpleNamespace(id=UID, username="u", email=None, is_active=True, role_id=1,
                                                                  created_at=datetime.now(timezone.utc), imei_number=None, is_mobile_user=False)),
            "update_user": AsyncMock(return_value=SimpleNamespace(id=UID, username="u", email=None, is_active=True, role_id=2,
                                                                  created_at=datetime.now(timezone.utc), imei_number=None, is_mobile_user=False)),
            "delete_user": AsyncMock(),
            "create_perm": AsyncMock(return_value=SimpleNamespace(id=9, resource="alerts", action="read", scope="GLOBAL")),
        }
        patches = [
            patch.object(roles_router, "create_role_service", self.m["create_role"]),
            patch.object(roles_router, "update_role_service", self.m["update_role"]),
            patch.object(roles_router, "delete_role_service", self.m["delete_role"]),
            patch.object(roles_router, "assign_permission_to_role", self.m["assign"]),
            patch.object(roles_router, "remove_permission_from_role", self.m["remove"]),
            patch.object(roles_router, "add_role_inheritance", self.m["inherit"]),
            patch.object(roles_router, "grant_decodio_read_to_operator", self.m["workflow"]),
            patch.object(users_router, "create_user", self.m["create_user"]),
            patch.object(users_router, "update_user", self.m["update_user"]),
            patch.object(users_router, "delete_user", self.m["delete_user"]),
            patch.object(permissions_router, "create_permission", self.m["create_perm"]),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        for module in (roles_router, users_router, permissions_router):
            app.include_router(module.router)
            app.dependency_overrides[module.get_db] = lambda: object()
        self.client = TestClient(app)

    # (method, url, json, mock that must not run unless authorised, expected audit action, resource id)
    CASES = [
        ("POST", "/roles/", {"name": "ops", "level": 2}, "create_role", "role.create", "5"),
        ("PUT", "/roles/5", {"name": "ops2", "level": 3}, "update_role", "role.update", "5"),
        ("DELETE", "/roles/5", None, "delete_role", "role.delete", "5"),
        ("POST", "/roles/5/permissions", {"permission_id": 9}, "assign", "role.permission_grant", "5"),
        ("DELETE", "/roles/5/permissions/9", None, "remove", "role.permission_revoke", "5"),
        ("POST", "/roles/inheritance", {"parent_role_id": 1, "child_role_id": 2}, "inherit", "role.inheritance_add", "1"),
        ("POST", "/roles/workflows/decodio-read-operator", None, "workflow", "role.workflow_apply", None),
        ("POST", "/permissions/", {"resource": "alerts", "action": "read"}, "create_perm", "permission.create", None),
        ("POST", "/users/", {"username": "u", "email": "u@x.io", "password": "Str0ng-Pass-9!", "role_id": 1}, "create_user", "user.create", str(UID)),
        ("PUT", f"/users/{UID}", {"username": "u", "email": "u@x.io", "role_id": 2}, "update_user", "user.update", str(UID)),
        ("DELETE", f"/users/{UID}", None, "delete_user", "user.delete", str(UID)),
    ]

    def call(self, method, url, body, headers=None):
        return self.client.request(method, url, json=body, headers=headers or {})

    def test_unauthenticated_gets_401_and_nothing_runs_or_is_logged(self):
        for method, url, body, mock, _, _ in self.CASES:
            self.assertEqual(self.call(method, url, body).status_code, 401, f"{method} {url}")
            self.m[mock].assert_not_awaited()
        self.assertEqual(self.entries, [])

    def test_non_admin_gets_403_and_nothing_runs(self):
        for role in ("OPERATOR", "VIEWER"):
            for method, url, body, mock, _, _ in self.CASES:
                r = self.call(method, url, body, _auth(uuid.uuid4(), role))
                self.assertEqual(r.status_code, 403, f"{role} {method} {url}")
                self.m[mock].assert_not_awaited()

    def test_non_admin_attempts_are_recorded_as_failed(self):
        self.call("DELETE", "/roles/5/permissions/9", None, _auth(uuid.uuid4(), "OPERATOR"))
        (e,) = self.entries
        self.assertEqual((e["action"], e["status_code"], e["success"]), ("role.permission_revoke", 403, False))

    def test_admin_succeeds_and_each_change_is_audited_with_the_admin_as_actor(self):
        for method, url, body, mock, action, resource_id in self.CASES:
            self.entries.clear()
            r = self.call(method, url, body, _auth(ADMIN, "ADMIN"))
            self.assertIn(r.status_code, (200, 201), f"{method} {url}: {r.status_code} {r.text}")
            self.m[mock].assert_awaited_once()
            self.assertEqual(len(self.entries), 1, f"{method} {url}: {[e['action'] for e in self.entries]}")
            e = self.entries[0]
            self.assertEqual((e["action"], e["user_id"], e["role"], e["success"], e["status_code"]),
                             (action, ADMIN, "ADMIN", True, r.status_code), f"{method} {url}")
            self.assertEqual(e["resource_id"], resource_id, f"{method} {url}")
            self.m[mock].reset_mock()

    def test_revoke_details_carry_the_permission_id_only(self):
        self.client.delete("/roles/5/permissions/9", headers=_auth(ADMIN, "ADMIN"))
        (e,) = self.entries
        self.assertEqual(e["details"], {"permission_id": 9})
        self.m["remove"].assert_awaited_once()
        self.assertEqual(self.m["remove"].await_args.args[:2], (5, 9))

    def test_no_password_reaches_the_audit_entry(self):
        self.client.post("/users/", json=self.CASES[8][2], headers=_auth(ADMIN, "ADMIN"))
        self.assertNotIn("Str0ng-Pass-9!", repr(self.entries))

    def test_the_formerly_open_endpoint_now_depends_on_the_admin_check(self):
        from app.deps import require_admin_role

        route = next(r for r in roles_router.router.routes if r.path == "/roles/{role_id}/permissions/{permission_id}")
        calls = []

        def walk(dep):
            calls.append(dep.call)
            for d in dep.dependencies:
                walk(d)

        walk(route.dependant)
        self.assertIn(require_admin_role, calls)


if __name__ == "__main__":
    unittest.main()
