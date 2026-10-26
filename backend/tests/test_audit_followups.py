"""Audit follow-ups: one row per request (legacy writers folded into the
middleware row), before/after summaries for user and role changes, and
password-reset events.

Run from backend/:  python -m unittest tests.test_audit_followups
"""

import json
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app import audit
from app.audit import writer
from app.audit.middleware import AuditMiddleware
from app.core.rate_limiter import limiter
from app.core.security import create_access_token, hash_password
from app.models import AuditLog
from app.routers import auth_router, roles_router, users_router
from app.services import audit_service, role_service

ADMIN = uuid.uuid4()
SECRET_HASH = "$2b$12$SECRET-HASH-MUST-NEVER-APPEAR"


def _auth(user_id=ADMIN, role="ADMIN") -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


class Base(unittest.TestCase):
    def setUp(self):
        self.entries: list[dict] = []
        p = patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True)
        p.start()
        self.addCleanup(p.stop)


class ExplodingDb:
    """Any use means a legacy row was written (it must not be inside a request)."""

    def add(self, *a, **k):
        raise AssertionError("db.add called")

    async def commit(self):
        raise AssertionError("db.commit called")


class TestLegacyWritersFoldIntoTheMiddlewareRow(Base):
    def setUp(self):
        super().setUp()
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        r = APIRouter()

        @r.post("/sms/tracks/{track_id}/classify")
        async def classify(track_id: str):
            await audit_service.write_audit_log(
                ExplodingDb(), ADMIN, "SMS_TRACK_CLASSIFY", "sms_track", track_id,
                {"classification": "HOSTILE", "threat_level": "HIGH"},
            )
            return {"ok": True}

        @r.post("/geospatial/sources/{source_id}/activate")
        async def activate(source_id: str):
            await audit_service.write_audit_log(
                ExplodingDb(), ADMIN, "GEOSPATIAL_SOURCE_ACTIVATED", "GEOSPATIAL_INGESTION_SOURCE", uuid.UUID(source_id),
                {"source_name": "s1"},
            )
            return {"ok": True}

        app.include_router(r)
        self.client = TestClient(app)

    def test_sms_classify_produces_one_row_with_the_extra_detail(self):
        track = str(uuid.uuid4())
        r = self.client.post(f"/sms/tracks/{track}/classify", headers=_auth())
        self.assertEqual(r.status_code, 200)
        (e,) = self.entries
        self.assertEqual((e["action"], e["resource_type"], e["resource_id"]), ("sms.track_classify", "sms_track", track))
        self.assertEqual((e["user_id"], e["status_code"], e["success"]), (ADMIN, 200, True))
        self.assertEqual(e["details"], {"classification": "HOSTILE", "threat_level": "HIGH"})
        self.assertTrue(e["ip_address"] and e["request_id"])  # request context came from the middleware row

    def test_geospatial_source_change_produces_one_row(self):
        source = str(uuid.uuid4())
        self.client.post(f"/geospatial/sources/{source}/activate", headers=_auth())
        (e,) = self.entries
        self.assertEqual((e["action"], e["resource_type"], e["resource_id"]), ("geospatial.source_activated", "geospatial_ingestion_source", source))

    def test_outside_a_request_the_legacy_row_is_still_written_directly(self):
        db = MagicMock()
        db.commit = AsyncMock()
        import asyncio

        row = asyncio.run(audit_service.write_audit_log(db, ADMIN, "SMS_TRACK_CLASSIFY", "sms_track", None, {"a": 1}))
        db.add.assert_called_once()
        self.assertIsInstance(db.add.call_args.args[0], AuditLog)
        self.assertEqual(db.add.call_args.args[0].action, "SMS_TRACK_CLASSIFY")
        db.commit.assert_awaited_once()
        self.assertIsNotNone(row)
        self.assertEqual(self.entries, [])  # and no second (audit queue) entry

    def test_action_name_mapping(self):
        self.assertEqual(audit_service._dotted_action("GEOSPATIAL_SOURCE_REGISTERED"), "geospatial.source_registered")
        self.assertEqual(audit_service._dotted_action("SMS_THREAT_STATUS_UPDATE"), "sms.threat_status_update")


class TestRoleWorkflowSingleRow(Base):
    def setUp(self):
        super().setUp()
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(roles_router.router)
        self.db = MagicMock()
        self.db.add = MagicMock()
        self.db.flush = AsyncMock()
        self.db.commit = AsyncMock()
        results = [
            SimpleNamespace(scalar_one_or_none=lambda: SimpleNamespace(id=2, name="OPERATOR")),
            SimpleNamespace(scalar_one_or_none=lambda: SimpleNamespace(id=7)),
            SimpleNamespace(scalar_one_or_none=lambda: SimpleNamespace(id=8)),
            SimpleNamespace(),
            SimpleNamespace(rowcount=1),
        ]
        self.db.execute = AsyncMock(side_effect=results)
        app.dependency_overrides[roles_router.get_db] = lambda: self.db
        self.client = TestClient(app)

    def test_workflow_request_writes_exactly_one_audit_row_with_the_detail(self):
        r = self.client.post("/roles/workflows/decodio-read-operator", headers=_auth())
        self.assertEqual(r.status_code, 200, r.text)
        for call in self.db.add.call_args_list:
            self.assertNotIsInstance(call.args[0], AuditLog)  # no legacy row
        (e,) = self.entries
        self.assertEqual((e["action"], e["resource_type"], e["user_id"], e["success"]), ("role.workflow_apply", "role", ADMIN, True))
        self.assertEqual(e["details"]["granted"], "decodio:read")
        self.assertEqual(e["details"]["removed"], ["decodio:write"])


class _Db:
    """AsyncSession stand-in whose get() returns canned rows."""

    def __init__(self, rows):
        self.rows = rows

    async def get(self, model, key):
        return self.rows.get((model.__name__, key))


class TestBeforeAfterSummaries(Base):
    def setUp(self):
        super().setUp()
        self.uid = uuid.uuid4()
        self.user = SimpleNamespace(id=self.uid, username="alice", email="old@x.io", role_id=1, is_active=True,
                                    is_mobile_user=False, imei_number=None, hashed_password=SECRET_HASH)
        self.role = SimpleNamespace(id=5, name="ops", level=1)
        self.db = _Db({("User", self.uid): self.user, ("Role", 5): self.role})
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(users_router.router)
        app.include_router(roles_router.router)
        app.dependency_overrides[users_router.get_db] = lambda: self.db
        app.dependency_overrides[roles_router.get_db] = lambda: self.db
        self.client = TestClient(app)

    def test_user_update_records_changed_fields_with_old_and_new_values_and_no_secrets(self):
        async def fake_update(user_id, data, db):
            self.user.email, self.user.role_id = "new@x.io", 2  # the service mutates the row
            return SimpleNamespace(id=self.uid, username="alice", email="new@x.io", is_active=True, role_id=2,
                                   created_at=None, imei_number=None, is_mobile_user=False, hashed_password=SECRET_HASH)

        with patch.object(users_router, "update_user", fake_update):
            r = self.client.put(f"/users/{self.uid}", json={"username": "alice", "email": "new@x.io", "role_id": 2}, headers=_auth())
        self.assertEqual(r.status_code, 200, r.text)
        (e,) = self.entries
        self.assertEqual(e["action"], "user.update")
        self.assertEqual(e["details"]["changed_fields"], ["email", "role_id"])
        self.assertEqual(e["details"]["changes"], {"email": ["old@x.io", "new@x.io"], "role_id": [1, 2]})
        self.assertNotIn(SECRET_HASH, json.dumps(self.entries, default=str))
        self.assertNotIn("hashed_password", json.dumps(self.entries, default=str))

    def test_user_update_with_no_real_change_records_an_empty_change_set(self):
        async def fake_update(user_id, data, db):
            return self.user

        with patch.object(users_router, "update_user", fake_update):
            self.client.put(f"/users/{self.uid}", json={"username": "alice", "email": "old@x.io", "role_id": 1}, headers=_auth())
        (e,) = self.entries
        self.assertEqual(e["details"]["changes"], {})

    def test_user_create_and_delete_summaries(self):
        created = SimpleNamespace(id=self.uid, username="bob", email="b@x.io", is_active=True, role_id=1, created_at=None,
                                  imei_number=None, is_mobile_user=False)
        with patch.object(users_router, "create_user", AsyncMock(return_value=created)):
            self.client.post("/users/", json={"username": "bob", "email": "b@x.io", "password": "Str0ng-Pass-9!", "role_id": 1}, headers=_auth())
        e = self.entries[-1]
        self.assertEqual(e["details"], {"username": "bob", "email": "b@x.io", "role": 1, "is_mobile_user": False})
        self.assertNotIn("Str0ng-Pass-9!", json.dumps(self.entries, default=str))

        self.entries.clear()
        with patch.object(users_router, "delete_user", AsyncMock()):
            self.client.delete(f"/users/{self.uid}", headers=_auth())
        e = self.entries[-1]
        self.assertEqual(e["details"], {"username": "alice", "email": "old@x.io", "role_id": 1})

    def test_role_update_and_delete_summaries(self):
        async def fake_update(role_id, name, level, db):
            self.role.name, self.role.level = name, level
            return self.role

        with patch.object(roles_router, "update_role_service", fake_update):
            self.client.put("/roles/5", json={"name": "ops2", "level": 3}, headers=_auth())
        e = self.entries[-1]
        self.assertEqual((e["action"], e["resource_id"]), ("role.update", "5"))
        self.assertEqual(e["details"]["changes"], {"name": ["ops", "ops2"], "level": [1, 3]})

        self.entries.clear()
        with patch.object(roles_router, "delete_role_service", AsyncMock()):
            self.client.delete("/roles/5", headers=_auth())
        e = self.entries[-1]
        self.assertEqual((e["action"], e["resource_id"]), ("role.delete", "5"))
        self.assertEqual(e["details"], {"name": "ops2", "level": 3})

    def test_revoke_records_the_role_as_resource_and_permission_in_details(self):
        with patch.object(roles_router, "remove_permission_from_role", AsyncMock()):
            self.client.delete("/roles/5/permissions/9", headers=_auth())
        (e,) = self.entries
        self.assertEqual((e["action"], e["resource_type"], e["resource_id"]), ("role.permission_revoke", "role", "5"))
        self.assertEqual(e["details"], {"permission_id": 9})

    def test_snapshot_failure_never_breaks_the_request(self):
        class BrokenDb:
            async def get(self, *a):
                raise RuntimeError("db down")

        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(users_router.router)
        app.dependency_overrides[users_router.get_db] = lambda: BrokenDb()
        with patch.object(users_router, "update_user", AsyncMock(return_value=self.user)):
            r = TestClient(app).put(f"/users/{self.uid}", json={"username": "alice", "email": "e@x.io", "role_id": 1}, headers=_auth())
        self.assertEqual(r.status_code, 200)
        (e,) = self.entries
        self.assertEqual(e["details"]["changes"], {})


class TestPasswordResetEvents(Base):
    def setUp(self):
        super().setUp()
        for p in (patch.object(limiter, "enabled", False),):
            p.start()
            self.addCleanup(p.stop)
        self.user = SimpleNamespace(id=uuid.uuid4(), username="alice", is_active=True, hashed_password=hash_password("Old-Password-1!"))
        self.found = self.user
        self.db = MagicMock()
        self.db.add = MagicMock()
        self.db.commit = AsyncMock()
        self.db.execute = AsyncMock(side_effect=lambda *_: SimpleNamespace(scalar_one_or_none=lambda: self.found))
        app = FastAPI()
        app.state.limiter = limiter
        app.add_middleware(AuditMiddleware)
        app.include_router(auth_router.router)
        app.dependency_overrides[auth_router.get_db] = lambda: self.db
        self.client = TestClient(app)

    def test_request_for_a_known_account_records_the_user(self):
        r = self.client.post("/auth/password-reset/request", json={"identifier": "alice"})
        self.assertEqual(r.status_code, 200)
        (e,) = [x for x in self.entries if x["action"] == "auth.password_reset_request"]
        self.assertEqual((e["user_id"], e["username"], e["success"]), (self.user.id, "alice", True))
        self.assertEqual(e["details"], {"user_found": True})
        # the token handed back (if any) is never in the audit entry
        token = r.json().get("reset_token")
        if token:
            self.assertNotIn(token, json.dumps(self.entries, default=str))

    def test_request_for_an_unknown_account_records_the_typed_identifier(self):
        self.found = None
        r = self.client.post("/auth/password-reset/request", json={"identifier": "nobody@x.io"})
        self.assertEqual(r.status_code, 200)  # the response is still generic
        (e,) = self.entries
        self.assertEqual((e["user_id"], e["username"], e["details"]), (None, "nobody@x.io", {"user_found": False}))

    def test_confirm_success_and_failures_never_record_the_token_or_password(self):
        token_row = SimpleNamespace(
            user_id=self.user.id, user=self.user, used_at=None,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        self.found = token_row
        new_pw = "Brand-New-Pass-9!"
        r = self.client.post("/auth/password-reset/confirm", json={"token": "RAW-RESET-TOKEN-123", "new_password": new_pw})
        self.assertEqual(r.status_code, 200, r.text)
        (e,) = self.entries
        self.assertEqual((e["action"], e["user_id"], e["username"], e["success"]), ("auth.password_reset_confirm", self.user.id, "alice", True))

        self.entries.clear()
        self.found = None  # invalid token
        r = self.client.post("/auth/password-reset/confirm", json={"token": "RAW-RESET-TOKEN-456", "new_password": new_pw})
        self.assertEqual(r.status_code, 400)
        (e,) = self.entries
        self.assertEqual((e["success"], e["details"]["reason"], e["user_id"]), (False, "invalid_or_expired_token", None))

        self.entries.clear()
        r = self.client.post("/auth/password-reset/confirm", json={"token": "RAW-RESET-TOKEN-789", "new_password": "pw1!x"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.entries[-1]["details"]["reason"], "weak_password")

        blob = json.dumps(self.entries, default=str)
        for secret in ("RAW-RESET-TOKEN", new_pw, "pw1!x"):
            self.assertNotIn(secret, blob)

    def test_confirm_with_a_matching_token_but_same_password_is_recorded_as_failed(self):
        same = "Old-Password-1!"
        token_row = SimpleNamespace(
            user_id=self.user.id, user=self.user, used_at=None,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        self.found = token_row
        r = self.client.post("/auth/password-reset/confirm", json={"token": "T0KEN-xyz", "new_password": same})
        self.assertEqual(r.status_code, 400)
        (e,) = self.entries
        self.assertEqual((e["success"], e["details"]["reason"], e["user_id"]), (False, "same_password", self.user.id))
        self.assertNotIn(same, json.dumps(self.entries, default=str))


class TestFiltersEndpointIsNotAuditedAsAView(unittest.TestCase):
    def test_default_include_and_exclude_lists(self):
        from app.audit.config import AuditSettings
        from app.audit.middleware import _matches

        cfg = AuditSettings()
        # the dropdown-options endpoint is excluded...
        self.assertTrue(_matches(cfg.exclude_patterns, "/api/audit-logs/filters"))
        # ...while viewing, opening and exporting entries are still included
        for template in ("/api/audit-logs", "/api/audit-logs/{log_id}", "/api/audit-logs/export"):
            self.assertTrue(_matches(cfg.include_get_patterns, template), template)
            self.assertFalse(_matches(cfg.exclude_patterns, template), template)


if __name__ == "__main__":
    unittest.main()
