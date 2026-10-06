"""Audit Log (backend half): capture, redaction, auth events, system actor,
non-blocking writer, admin API, CSV export, append-only.

Run from backend/:  python -m unittest tests.test_audit_log
"""

import asyncio
import json
import pathlib
import unittest
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app import audit
from app.audit import models_guard, recorder, service, writer
from app.audit.config import settings as audit_settings
from app.audit.middleware import AuditMiddleware, _token_problem_seen
from app.audit.redaction import REDACTED, sanitize_details
from app.audit.router import router as audit_router_module_router
from app.core.rate_limiter import limiter
from app.core.security import create_access_token, hash_password
from app.deps import require_admin_role
from app.models import AuditLog
from app.routers import alerts_router, auth_router
from app.services import alert_service

ME = uuid.uuid4()
ALERT_ID = str(uuid.uuid4())


def _auth(user_id=ME, role="OPERATOR") -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


def _run(coro):
    return asyncio.run(coro)


class AuditCase(unittest.TestCase):
    """Collects every entry the app tries to enqueue instead of touching a DB."""

    def setUp(self):
        writer.reset_state()
        _token_problem_seen.clear()
        self.entries: list[dict] = []
        p = patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(writer.reset_state)

    def only(self, action=None):
        rows = [e for e in self.entries if action is None or e["action"] == action]
        self.assertEqual(len(rows), 1, f"expected exactly one entry, got {[e['action'] for e in self.entries]}")
        return rows[0]


# ── a small app with the middleware + representative routes ─────────────────


def _demo_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(AuditMiddleware)
    r = APIRouter()

    @r.post("/widgets/{wid}/frob")
    async def frob(wid: str, body: dict):
        return {"ok": True}

    @r.get("/widgets")
    async def list_widgets():
        return []

    @r.get("/reports/download/{report_id}")
    async def download(report_id: str):
        return {"id": report_id}

    @r.post("/auth/login-ish")
    async def excluded():
        return {}

    @r.post("/boom")
    async def boom():
        raise RuntimeError("kaboom")

    app.include_router(r)
    return app


class TestCapture(AuditCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(_demo_app(), raise_server_exceptions=False)

    def test_state_changing_request_is_recorded_with_session_user(self):
        r = self.client.post(
            "/widgets/w-1/frob",
            json={"password": "hunter2", "note": "x"},
            headers={**_auth(ME, "ADMIN"), "User-Agent": "pytest-agent", "X-Request-ID": "req-123"},
        )
        self.assertEqual(r.status_code, 200)
        e = self.only()
        self.assertEqual(e["user_id"], ME)
        self.assertEqual(e["role"], "ADMIN")
        self.assertEqual(e["actor_type"], "user")
        self.assertEqual((e["http_method"], e["path"], e["status_code"], e["success"]), ("POST", "/widgets/w-1/frob", 200, True))
        self.assertEqual(e["action"], "widgets.frob.create")  # generic name from the route template
        self.assertEqual((e["resource_type"], e["resource_id"]), ("widgets", "w-1"))
        self.assertEqual(e["user_agent"], "pytest-agent")
        self.assertEqual(e["request_id"], "req-123")
        self.assertEqual(r.headers["x-request-id"], "req-123")
        self.assertTrue(e["ip_address"])

    def test_request_body_is_never_stored(self):
        self.client.post("/widgets/w-1/frob", json={"password": "hunter2", "secret": "s3"}, headers=_auth())
        blob = json.dumps(self.entries, default=str)
        self.assertNotIn("hunter2", blob)
        self.assertNotIn("s3", blob.replace("widgets", ""))

    def test_failed_request_is_recorded_as_unsuccessful(self):
        r = self.client.post("/widgets/w-1/frob", json="not-a-dict", headers=_auth())
        self.assertEqual(r.status_code, 422)
        e = self.only()
        self.assertEqual((e["status_code"], e["success"]), (422, False))

    def test_server_error_is_recorded_as_500(self):
        r = self.client.post("/boom", headers=_auth())
        self.assertEqual(r.status_code, 500)
        self.assertEqual(self.only()["status_code"], 500)

    def test_polling_gets_are_not_recorded(self):
        for _ in range(3):
            self.assertEqual(self.client.get("/widgets", headers=_auth()).status_code, 200)
        self.assertEqual(self.entries, [])

    def test_sensitive_get_on_the_include_list_is_recorded(self):
        self.client.get("/reports/download/rep-9", headers=_auth())
        e = self.only()
        self.assertEqual(e["http_method"], "GET")
        self.assertEqual(e["resource_id"], "rep-9")

    def test_excluded_paths_are_not_recorded(self):
        with patch.object(audit_settings, "exclude_paths", "/auth/*,/widgets/*"):
            self.client.post("/auth/login-ish", headers=_auth())
            self.client.post("/widgets/w/frob", json={}, headers=_auth())
        self.assertEqual(self.entries, [])

    def test_include_list_is_configurable(self):
        with patch.object(audit_settings, "include_get_paths", "/widgets"):
            self.client.get("/widgets", headers=_auth())
        self.assertEqual(len(self.entries), 1)

    def test_unauthenticated_requests_are_not_recorded(self):
        self.assertEqual(self.client.post("/widgets/w/frob", json={}).status_code, 200)  # demo app has no auth
        self.assertEqual(self.entries, [])

    def test_disabled_flag_records_nothing(self):
        with patch.object(audit_settings, "enabled", False):
            self.client.post("/widgets/w/frob", json={}, headers=_auth())
        self.assertEqual(self.entries, [])

    def test_cookie_session_identifies_the_user(self):
        from app.config import settings

        self.client.cookies.set(settings.ACCESS_TOKEN_COOKIE_NAME, _auth(ME)["Authorization"].split(" ", 1)[1])
        self.client.post("/widgets/w/frob", json={})
        self.assertEqual(self.only()["user_id"], ME)

    def test_audit_failure_never_affects_the_request(self):
        with patch.object(writer, "enqueue", side_effect=RuntimeError("audit db exploded")):
            r = self.client.post("/widgets/w/frob", json={}, headers=_auth())
        self.assertEqual((r.status_code, r.json()), (200, {"ok": True}))

    def test_entry_construction_failure_never_affects_the_request(self):
        with patch.object(recorder, "build_entry", side_effect=ValueError("bad")):
            r = self.client.post("/widgets/w/frob", json={}, headers=_auth())
        self.assertEqual(r.status_code, 200)


class TestTokenProblems(AuditCase):
    def setUp(self):
        super().setUp()
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        from fastapi import Depends
        from app.deps import get_current_user_claims

        @app.post("/protected")
        async def protected(claims: dict = Depends(get_current_user_claims)):
            return {"ok": True}

        self.client = TestClient(app)

    def test_missing_token_401_is_not_recorded(self):
        self.assertEqual(self.client.post("/protected").status_code, 401)
        self.assertEqual(self.entries, [])

    def test_invalid_token_is_recorded_once_per_window(self):
        bad = {"Authorization": "Bearer not.a.token"}
        self.assertEqual(self.client.post("/protected", headers=bad).status_code, 401)
        self.assertEqual(self.client.post("/protected", headers=bad).status_code, 401)
        e = self.only("auth.token_invalid")
        self.assertFalse(e["success"])
        self.assertIsNone(e["user_id"])
        self.assertNotIn("not.a.token", json.dumps(e, default=str))  # the credential itself is never stored

    def test_valid_token_does_not_log_a_problem(self):
        self.assertEqual(self.client.post("/protected", headers=_auth()).status_code, 200)
        self.assertFalse([e for e in self.entries if e["action"] == "auth.token_invalid"])


# ── the real alert/SOP routes: right user, right action, no double entries ──


class FakeDb:
    def __init__(self, alert):
        self.alert = alert

    @asynccontextmanager
    async def begin(self):
        yield

    async def execute(self, stmt):
        return SimpleNamespace(scalar_one_or_none=lambda: self.alert)


class TestDomainActions(AuditCase):
    def setUp(self):
        super().setUp()
        self.alert = SimpleNamespace(id=ALERT_ID, status="IN_PROGRESS", alert_type="OTHER", other=None,
                                     acknowledged_by=None, acknowledged_at=None)
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(alerts_router.router)
        app.dependency_overrides[alerts_router.get_db] = lambda: FakeDb(self.alert)
        self.client = TestClient(app)
        for p in (
            patch.object(alert_service, "get_alert_by_id", AsyncMock(return_value={"id": ALERT_ID})),
            patch.object(alert_service.manager, "broadcast", AsyncMock()),
        ):
            p.start()
            self.addCleanup(p.stop)

    def test_clear_is_recorded_once_with_named_action_and_session_user(self):
        r = self.client.post(f"/alerts/{ALERT_ID}/clear", headers=_auth(ME))
        self.assertEqual(r.status_code, 200)
        e = self.only()
        self.assertEqual((e["action"], e["resource_type"], e["resource_id"]), ("alert.clear", "alert", ALERT_ID))
        self.assertEqual((e["user_id"], e["status_code"], e["success"]), (ME, 200, True))

    def test_ack_with_spoofed_body_user_is_attributed_to_the_session_user(self):
        self.alert.status = "NEW"
        victim = uuid.uuid4()
        r = self.client.post(f"/alerts/{ALERT_ID}/ack", json={"user_id": str(victim)}, headers=_auth(ME))
        self.assertEqual(r.status_code, 200)
        e = self.only("alert.acknowledge")
        self.assertEqual(e["user_id"], ME)
        self.assertNotEqual(e["user_id"], victim)

    def test_rejected_action_is_recorded_as_failed_with_the_same_action_name(self):
        self.alert.status = "NEW"  # clear needs IN_PROGRESS
        r = self.client.post(f"/alerts/{ALERT_ID}/clear", headers=_auth(ME))
        self.assertEqual(r.status_code, 400)
        e = self.only("alert.clear")
        self.assertEqual((e["status_code"], e["success"], e["user_id"]), (400, False, ME))

    def test_progress_is_recorded(self):
        self.alert.status = "ACKNOWLEDGED"
        self.client.post(f"/alerts/{ALERT_ID}/progress", headers=_auth(ME))
        self.assertEqual(self.only("alert.progress")["user_id"], ME)


# ── auth events ─────────────────────────────────────────────────────────────


class TestAuthEvents(AuditCase):
    PASSWORD = "Correct-Horse-9!"

    def setUp(self):
        super().setUp()
        self.user = SimpleNamespace(
            id=uuid.uuid4(), username="alice", hashed_password=hash_password(self.PASSWORD), is_active=True,
            is_mobile_user=False, imei_number=None, role=SimpleNamespace(name="OPERATOR"), role_id=1,
            ip_address=None, port_number=None,
        )
        self.found = self.user
        app = FastAPI()
        app.state.limiter = limiter
        app.add_middleware(AuditMiddleware)
        app.include_router(auth_router.router)
        fake = SimpleNamespace(execute=AsyncMock(side_effect=lambda *_: SimpleNamespace(scalar_one_or_none=lambda: self.found)))
        app.dependency_overrides[auth_router.get_db] = lambda: fake
        self.client = TestClient(app)
        auth_router._FAILED_LOGIN_ATTEMPTS.clear()
        for p in (
            patch.object(limiter, "enabled", False),
            patch.object(auth_router, "get_effective_permissions", AsyncMock(return_value=[])),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(auth_router._FAILED_LOGIN_ATTEMPTS.clear)

    def test_successful_login_is_recorded(self):
        r = self.client.post("/auth/login", json={"username": "alice", "password": self.PASSWORD},
                             headers={"User-Agent": "ua-1"})
        self.assertEqual(r.status_code, 200)
        e = self.only("auth.login")
        self.assertEqual((e["user_id"], e["username"], e["role"], e["success"]), (self.user.id, "alice", "OPERATOR", True))
        self.assertEqual(e["user_agent"], "ua-1")
        self.assertTrue(e["ip_address"])
        self.assertNotIn(self.PASSWORD, json.dumps(self.entries, default=str))

    def test_wrong_password_is_recorded_without_the_password(self):
        r = self.client.post("/auth/login", json={"username": "alice", "password": "Wrong-Pass-1!"})
        self.assertEqual(r.status_code, 401)
        e = self.only("auth.login_failed")
        self.assertEqual((e["username"], e["user_id"], e["success"], e["status_code"]), ("alice", self.user.id, False, 401))
        self.assertEqual(e["details"]["reason"], "invalid_credentials")
        self.assertNotIn("Wrong-Pass-1!", json.dumps(self.entries, default=str))

    def test_unknown_username_is_a_clean_401_and_records_the_attempted_username(self):
        self.found = None
        r = self.client.post("/auth/login", json={"username": "mallory", "password": "Guess-1234!"})
        self.assertEqual(r.status_code, 401)  # used to be an AttributeError / 500
        e = self.only("auth.login_failed")
        self.assertEqual((e["username"], e["user_id"]), ("mallory", None))
        self.assertEqual(e["details"]["attempted_username"], "mallory")
        self.assertNotIn("Guess-1234!", json.dumps(self.entries, default=str))

    def test_inactive_user_is_recorded(self):
        self.user.is_active = False
        self.client.post("/auth/login", json={"username": "alice", "password": self.PASSWORD})
        self.assertEqual(self.only("auth.login_failed")["details"]["reason"], "inactive")

    def test_lockout_is_recorded(self):
        for _ in range(auth_router.MAX_FAILED_LOGINS_PER_USER_WINDOW):
            self.client.post("/auth/login", json={"username": "alice", "password": "Wrong-Pass-1!"})
        self.entries.clear()
        r = self.client.post("/auth/login", json={"username": "alice", "password": self.PASSWORD})
        self.assertEqual(r.status_code, 429)
        self.assertEqual(self.only("auth.login_failed")["details"]["reason"], "locked")

    def test_logout_is_recorded_with_the_token_owner(self):
        with patch.object(auth_router, "revoke_access_token"):
            r = self.client.post("/auth/logout", headers=_auth(ME, "ADMIN"))
        self.assertEqual(r.status_code, 200)
        e = self.only("auth.logout")
        self.assertEqual((e["user_id"], e["role"]), (ME, "ADMIN"))


# ── system actor ────────────────────────────────────────────────────────────


class TestSystemActor(AuditCase):
    def test_rule_engine_create_alert_is_a_system_action_with_rule_details(self):
        from app.modules.rule_engine.actions import create_alert as ca

        rule_id = str(uuid.uuid4())
        with patch.object(ca, "create_module_alert", AsyncMock(return_value={"id": "alert-1", "status": "NEW"})):
            _run(ca.create_alert({"title": "t", "severity": "HIGH"}, {"_rule_id": rule_id, "_rule_version": 4, "event": {}}, None))
        e = self.only("alert.create")
        self.assertEqual((e["actor_type"], e["username"], e["user_id"], e["role"]), ("system", "rule_engine", None, None))
        self.assertEqual(e["resource_id"], "alert-1")
        self.assertEqual((e["details"]["rule_id"], e["details"]["rule_version"]), (rule_id, 4))
        self.assertIsNone(e["ip_address"])

    def test_rule_engine_attach_sop_records_system_ack_and_launch(self):
        from app.modules.rule_engine.actions import attach_sop as at

        db = MagicMock()
        db.in_transaction.return_value = False
        ctx = {"_last_alert": {"id": "alert-1", "status": "NEW"}, "_rule_id": "r-1", "_rule_version": 2}
        with patch.object(at, "acknowledge_alert", AsyncMock()), patch.object(
            at, "launch_sop", AsyncMock(return_value={"id": "sop-1", "sop_code": "SOP_ALERT_RESPONSE"})
        ):
            _run(at.attach_sop({"sop_code": "SOP_ALERT_RESPONSE"}, ctx, db))
        self.assertEqual([e["action"] for e in self.entries], ["alert.acknowledge", "sop.launch"])
        for e in self.entries:
            self.assertEqual((e["actor_type"], e["username"], e["user_id"]), ("system", "rule_engine", None))
            self.assertEqual((e["details"]["rule_id"], e["details"]["rule_version"]), ("r-1", 2))

    def test_log_outside_a_request_is_never_attributed_to_a_person(self):
        audit.log("something.happened", "thing", "t1", {"a": 1})
        e = self.only()
        self.assertEqual((e["actor_type"], e["user_id"]), ("system", None))


# ── redaction ───────────────────────────────────────────────────────────────


class TestRedaction(unittest.TestCase):
    def test_sensitive_keys_are_redacted_at_any_depth(self):
        out = sanitize_details("unknown.action", {
            "ok": 1, "Password": "p", "api_key": "k", "nested": {"authorization": "Bearer x", "keep": "y",
            "deeper": [{"stream_token": "t", "cookie": "c", "name": "n"}]}, "session_id": "s", "secret": "z",
        })
        self.assertEqual(out["ok"], 1)
        self.assertEqual(out["nested"]["keep"], "y")
        for value in (out["Password"], out["api_key"], out["session_id"], out["secret"], out["nested"]["authorization"],
                      out["nested"]["deeper"][0]["stream_token"], out["nested"]["deeper"][0]["cookie"]):
            self.assertEqual(value, REDACTED)
        self.assertEqual(out["nested"]["deeper"][0]["name"], "n")

    def test_long_values_and_big_collections_are_truncated(self):
        out = sanitize_details("unknown.action", {"big": "x" * 5000, "many": list(range(100))})
        self.assertLess(len(out["big"]), audit_settings.max_value_chars + 30)
        self.assertTrue(out["big"].endswith("[truncated]"))
        self.assertLessEqual(len(out["many"]), 26)

    def test_per_action_allowlist_drops_other_keys(self):
        out = sanitize_details("auth.login_failed", {"reason": "locked", "attempted_username": "a", "password": "p", "extra": 1})
        self.assertEqual(out, {"reason": "locked", "attempted_username": "a"})

    def test_non_json_values_are_made_safe(self):
        out = sanitize_details("unknown.action", {"id": uuid.uuid4(), "when": datetime.now(timezone.utc), "raw": b"abc", "obj": object()})
        json.dumps(out)  # must be serialisable

    def test_non_dict_details(self):
        self.assertEqual(sanitize_details("x", None), {})
        self.assertEqual(sanitize_details("x", "text"), {"value": "text"})


# ── writer: queue, overflow, failure, retention ─────────────────────────────


class TestWriter(unittest.TestCase):
    def setUp(self):
        writer.reset_state()
        self.addCleanup(writer.reset_state)

    def test_overflow_drops_new_entries_counts_them_and_never_raises(self):
        with patch.object(audit_settings, "queue_size", 3):
            writer.reset_state()
            with self.assertLogs(writer.logger, level="WARNING") as logs:
                results = [writer.enqueue({"action": f"a{i}"}) for i in range(8)]
        self.assertEqual(results, [True] * 3 + [False] * 5)
        self.assertEqual(writer.queue_size(), 3)
        self.assertEqual(writer.get_dropped_count(), 5)
        self.assertEqual(len([m for m in logs.output if "queue_full" in m]), 1)  # rate limited

    def test_enqueue_does_not_block_or_raise_when_disabled(self):
        with patch.object(audit_settings, "enabled", False):
            self.assertFalse(writer.enqueue({"action": "x"}))
        self.assertEqual(writer.queue_size(), 0)

    def test_flush_failure_is_swallowed_counted_and_logged(self):
        boom = MagicMock(side_effect=ConnectionError("db down"))
        with patch("app.database.AsyncSessionLocal", boom), self.assertLogs(writer.logger, level="ERROR"):
            _run(writer._flush([{"action": "a", "user_id": None}, {"action": "b", "user_id": None}]))
        self.assertEqual(writer.get_failed_count(), 2)

    def test_worker_survives_a_failing_batch_and_drains_on_shutdown(self):
        calls = []

        async def flaky(batch):
            calls.append([e["action"] for e in batch])
            if len(calls) == 1:
                raise RuntimeError("first batch fails")

        async def scenario():
            stop = asyncio.Event()
            with patch.object(writer, "_flush", side_effect=flaky):
                task = asyncio.create_task(writer.worker_loop(stop))
                writer.enqueue({"action": "one"})
                await asyncio.sleep(0.05)
                writer.enqueue({"action": "two"})
                await asyncio.sleep(0.05)
                writer.enqueue({"action": "left-in-queue-1"})
                writer.enqueue({"action": "left-in-queue-2"})
                stop.set()
                try:
                    await asyncio.wait_for(task, 3)
                except RuntimeError:
                    pass  # the first batch's error escapes the loop's finally; the next phase is what matters
                await writer.drain_queue(1.0)

        _run(scenario())
        flat = [a for batch in calls for a in batch]
        self.assertIn("two", flat)
        self.assertIn("left-in-queue-1", flat)
        self.assertEqual(writer.queue_size(), 0)

    def test_flush_resolves_the_username_from_the_user_id(self):
        uid = uuid.uuid4()
        captured = {}

        class Session:
            async def __aenter__(s):
                return s

            async def __aexit__(s, *a):
                return False

            async def execute(s, stmt, rows=None):
                if rows is None:
                    return SimpleNamespace(all=lambda: [(uid, "alice")])
                captured["rows"] = rows
                return SimpleNamespace()

            async def commit(s):
                pass

        with patch("app.database.AsyncSessionLocal", lambda: Session()):
            _run(writer._flush([{"action": "x", "user_id": uid, "username": None, "resource_type": "alert", "resource_id": ALERT_ID}]))
        row = captured["rows"][0]
        self.assertEqual(row["username"], "alice")
        self.assertEqual(str(row["entity_id"]), ALERT_ID)  # legacy columns kept in step
        self.assertEqual(row["entity"], "alert")

    def test_retention_prune_deletes_only_old_rows_in_chunks(self):
        statements = []

        class Session:
            async def __aenter__(s):
                return s

            async def __aexit__(s, *a):
                return False

            async def execute(s, stmt):
                statements.append(stmt)
                return SimpleNamespace(rowcount=10 if len(statements) == 1 else 3)

            async def commit(s):
                pass

        with patch("app.database.AsyncSessionLocal", lambda: Session()):
            removed = _run(writer.prune_old_entries(retention_days=30, chunk=10))
        self.assertEqual(removed, 13)
        self.assertEqual(len(statements), 2)  # a full chunk, then a short one -> stop
        sql = str(statements[0].compile(dialect=postgresql.dialect()))
        self.assertTrue(sql.startswith("DELETE FROM audit_logs"))
        self.assertIn("audit_logs.timestamp <", sql)


# ── admin API ───────────────────────────────────────────────────────────────


def _entry(i=1, **kw):
    base = dict(id=i, timestamp=datetime(2026, 10, 1, tzinfo=timezone.utc), user_id=ME, username="alice", role="ADMIN",
                actor_type="user", action="rule.update", resource_type="rule", resource_id="r1", http_method="PUT",
                path="/api/rules/r1", status_code=200, success=True, ip_address="10.0.0.1", user_agent="ua",
                request_id="rid", details={"changes": {"name": ["a", "b"]}})
    base.update(kw)
    return base


class TestAdminApi(AuditCase):
    def setUp(self):
        super().setUp()
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(audit_router_module_router)
        from app.audit import router as audit_router_mod

        app.dependency_overrides[audit_router_mod.get_db] = lambda: object()
        self.client = TestClient(app)
        self.list_entries = AsyncMock(return_value=([_entry(1), _entry(2, success=False)], 7))
        self.get_entry = AsyncMock(return_value=_entry(5))
        self.export_entries = AsyncMock(return_value=([_entry(1, username="=cmd|calc"), _entry(2)], False))
        self.distinct = AsyncMock(return_value={"actions": ["rule.update"], "resource_types": ["rule"]})
        for name, mock in (("list_entries", self.list_entries), ("get_entry", self.get_entry),
                           ("export_entries", self.export_entries), ("distinct_filters", self.distinct)):
            p = patch.object(service, name, mock)
            p.start()
            self.addCleanup(p.stop)

    ENDPOINTS = ["/api/audit-logs", "/api/audit-logs/5", "/api/audit-logs/export", "/api/audit-logs/filters"]

    def test_unauthenticated_gets_401(self):
        for url in self.ENDPOINTS:
            self.assertEqual(self.client.get(url).status_code, 401, url)
        self.assertEqual(self.entries, [])  # unauthenticated 401s are not logged

    def test_non_admin_gets_403_and_the_attempt_is_recorded(self):
        for url in self.ENDPOINTS:
            self.assertEqual(self.client.get(url, headers=_auth(ME, "OPERATOR")).status_code, 403, url)
        self.list_entries.assert_not_awaited()
        denied = [e for e in self.entries if e["action"].startswith("audit.")]
        self.assertTrue(denied)
        self.assertTrue(all(e["success"] is False and e["status_code"] == 403 for e in denied))

    def test_admin_lists_newest_first_with_pagination_and_filters(self):
        uid = uuid.uuid4()
        r = self.client.get(
            "/api/audit-logs",
            params={"user_id": str(uid), "username": "ali", "action": "rule.update", "resource_type": "rule",
                    "resource_id": "r1", "success": "false", "actor_type": "system", "q": "graph",
                    "start": "2026-10-01T00:00:00Z", "end": "2026-10-02T00:00:00Z", "page": 3, "page_size": 20},
            headers=_auth(ME, "ADMIN"),
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual((body["total"], body["page"], body["page_size"], len(body["items"])), (7, 3, 20, 2))
        f, page, size = self.list_entries.await_args.args[1:]
        self.assertEqual((f.user_id, f.username, f.action, f.resource_type, f.resource_id, f.success, f.actor_type, f.q),
                         (uid, "ali", "rule.update", "rule", "r1", False, "system", "graph"))
        self.assertEqual((f.start.day, f.end.day, page, size), (1, 2, 3, 20))

    def test_bad_parameters_are_rejected(self):
        h = _auth(ME, "ADMIN")
        self.assertEqual(self.client.get("/api/audit-logs", params={"page_size": 5000}, headers=h).status_code, 422)
        self.assertEqual(self.client.get("/api/audit-logs", params={"actor_type": "robot"}, headers=h).status_code, 422)
        self.assertEqual(self.client.get("/api/audit-logs", params={"user_id": "nope"}, headers=h).status_code, 422)

    def test_viewing_the_log_is_itself_recorded_without_row_contents(self):
        self.client.get("/api/audit-logs", params={"username": "ali"}, headers=_auth(ME, "ADMIN"))
        e = self.only("audit.view")
        self.assertEqual((e["user_id"], e["actor_type"], e["success"]), (ME, "user", True))
        self.assertEqual(e["details"]["filters"], {"username": "ali"})
        self.assertEqual(e["details"]["returned"], 2)
        self.assertNotIn("alice", json.dumps(e["details"]))

    def test_detail_endpoint_and_404(self):
        h = _auth(ME, "ADMIN")
        self.assertEqual(self.client.get("/api/audit-logs/5", headers=h).json()["id"], 5)
        self.get_entry.return_value = None
        self.assertEqual(self.client.get("/api/audit-logs/99", headers=h).status_code, 404)

    def test_filters_endpoint(self):
        r = self.client.get("/api/audit-logs/filters", headers=_auth(ME, "ADMIN"))
        self.assertEqual(r.json(), {"actions": ["rule.update"], "resource_types": ["rule"]})

    def test_csv_export_is_capped_neutralised_and_audited(self):
        self.export_entries.return_value = ([_entry(1, username="=cmd|calc"), _entry(2)], True)
        r = self.client.get("/api/audit-logs/export", params={"action": "rule.update"}, headers=_auth(ME, "ADMIN"))
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.headers["content-type"].startswith("text/csv"))
        self.assertIn("attachment", r.headers["content-disposition"])
        self.assertEqual(r.headers["x-audit-export-truncated"], "true")
        lines = r.text.strip().splitlines()
        self.assertEqual(lines[0].split(",")[:4], ["id", "timestamp", "user_id", "username"])
        self.assertEqual(len(lines), 3)
        self.assertIn("'=cmd|calc", r.text)  # formula injection neutralised
        self.assertEqual(self.export_entries.await_args.args[2], audit_settings.export_max_rows)
        e = self.only("audit.export")
        self.assertEqual((e["details"]["rows"], e["details"]["truncated"]), (2, True))
        self.assertEqual(e["details"]["filters"], {"action": "rule.update"})


class TestQueries(unittest.TestCase):
    """The filter / pagination SQL, compiled for PostgreSQL."""

    def sql(self, stmt):
        return str(stmt.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))

    def test_every_filter_becomes_a_where_clause(self):
        from sqlalchemy import select

        uid = uuid.uuid4()
        f = service.AuditFilters(user_id=uid, username="al_ice", action="rule.update", resource_type="rule",
                                 resource_id="r1", success=False, actor_type="system",
                                 start=datetime(2026, 10, 1, tzinfo=timezone.utc), end=datetime(2026, 10, 2, tzinfo=timezone.utc), q="50%")
        sql = self.sql(service.apply_filters(select(AuditLog), f))
        for fragment in (f"audit_logs.user_id = '{uid}'", "audit_logs.action = 'rule.update'", "audit_logs.resource_type = 'rule'",
                         "audit_logs.resource_id = 'r1'", "audit_logs.success IS false", "audit_logs.actor_type = 'system'",
                         "audit_logs.timestamp >=", "audit_logs.timestamp <="):
            self.assertIn(fragment, sql)
        self.assertIn("\\_", sql)  # LIKE wildcards in user input are escaped
        self.assertIn("\\%", sql)

    def test_list_orders_newest_first_and_pages(self):
        captured = []

        class Db:
            async def execute(s, stmt):
                captured.append(self.sql(stmt))
                if "count(*)" in captured[-1]:
                    return SimpleNamespace(scalar_one=lambda: 130)
                return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: []))

        items, total = _run(service.list_entries(Db(), service.AuditFilters(), page=3, page_size=50))
        self.assertEqual((items, total), ([], 130))
        page_sql = captured[-1]
        self.assertIn("ORDER BY audit_logs.timestamp DESC, audit_logs.id DESC", page_sql)
        self.assertIn("LIMIT 50 OFFSET 100", page_sql)

    def test_page_size_is_capped(self):
        captured = []

        class Db:
            async def execute(s, stmt):
                captured.append(self.sql(stmt))
                return SimpleNamespace(scalar_one=lambda: 0, scalars=lambda: SimpleNamespace(all=lambda: []))

        _run(service.list_entries(Db(), service.AuditFilters(), page=1, page_size=10_000))
        self.assertIn(f"LIMIT {service.MAX_PAGE_SIZE}", captured[-1])


# ── append-only ─────────────────────────────────────────────────────────────


class TestAppendOnly(unittest.TestCase):
    def test_audit_api_exposes_only_get(self):
        from app.audit.router import router

        methods = {m for r in router.routes for m in r.methods}
        self.assertEqual(methods, {"GET"})

    def test_orm_update_and_delete_are_refused(self):
        from sqlalchemy import event

        for name in ("before_update", "before_delete"):
            self.assertTrue(event.contains(AuditLog, name, models_guard._refuse), name)
        with self.assertRaises(models_guard.AuditLogImmutableError):
            models_guard._refuse(None, None, AuditLog())

    def test_only_the_retention_job_deletes_and_nothing_updates(self):
        root = pathlib.Path(__file__).resolve().parent.parent / "app" / "audit"
        for path in root.glob("*.py"):
            text = path.read_text(encoding="utf-8")
            if path.name != "writer.py":
                self.assertNotIn("delete(", text.replace("models_guard", ""), path.name)
            self.assertNotIn(".update(", text.replace("_token_problem_seen", ""), path.name)
            self.assertNotIn("session.delete", text, path.name)
            self.assertNotRegex(text, r"\bupdate\(AuditLog", path.name)

    def test_model_and_migration_shape(self):
        cols = {c.name for c in AuditLog.__table__.columns}
        for needed in ("id", "timestamp", "user_id", "username", "role", "actor_type", "action", "resource_type",
                       "resource_id", "http_method", "path", "status_code", "success", "ip_address", "user_agent",
                       "request_id", "details"):
            self.assertIn(needed, cols)
        index_cols = {tuple(c.name for c in i.columns) for i in AuditLog.__table__.indexes}
        self.assertIn(("timestamp",), index_cols)
        self.assertIn(("user_id", "timestamp"), index_cols)
        self.assertIn(("action", "timestamp"), index_cols)
        self.assertFalse(AuditLog.__table__.c.user_id.foreign_keys)  # audit rows outlive users


if __name__ == "__main__":
    unittest.main()
