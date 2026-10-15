"""Audit client IP (trusted-proxy handling) and the plain audit.view throttle.

Run from backend/:  python -m unittest tests.test_audit_ip_and_views
"""

import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app.audit import router as audit_router_mod
from app.audit import service, writer
from app.audit.config import AuditSettings
from app.audit.config import settings as audit_settings
from app.audit.context import client_ip
from app.audit.middleware import AuditMiddleware
from app.core.security import create_access_token

ADMIN = uuid.uuid4()
OTHER_ADMIN = uuid.uuid4()


def _auth(user_id=ADMIN, role="ADMIN") -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "role": role})}


def _ip(peer, xff=None, trusted=None):
    headers = {"x-forwarded-for": xff} if xff is not None else {}
    scope = {"client": (peer, 5555)} if peer else {}
    if trusted is None:
        return client_ip(scope, headers)
    with patch.object(audit_settings, "trusted_proxies", trusted):
        return client_ip(scope, headers)


class TestClientIp(unittest.TestCase):
    def test_defaults_trust_loopback_and_the_docker_bridge_only(self):
        nets = {str(n) for n in AuditSettings().trusted_proxy_networks}
        self.assertEqual(nets, {"127.0.0.0/8", "::1/128", "172.16.0.0/12"})

    def test_direct_peer_is_used_when_there_is_no_forwarded_header(self):
        self.assertEqual(_ip("203.0.113.9"), "203.0.113.9")
        self.assertEqual(_ip("127.0.0.1"), "127.0.0.1")

    def test_header_from_an_untrusted_peer_is_ignored(self):
        # a client talking to the backend directly cannot choose its own address
        self.assertEqual(_ip("203.0.113.9", "10.1.1.1"), "203.0.113.9")
        self.assertEqual(_ip("192.168.1.105", "8.8.8.8, 1.1.1.1"), "192.168.1.105")

    def test_trusted_loopback_proxy_forwards_the_client(self):
        self.assertEqual(_ip("127.0.0.1", "203.0.113.7"), "203.0.113.7")
        self.assertEqual(_ip("::1", "203.0.113.7"), "203.0.113.7")

    def test_trusted_docker_bridge_proxy_forwards_the_client(self):
        self.assertEqual(_ip("172.18.0.4", "198.51.100.23"), "198.51.100.23")

    def test_rightmost_untrusted_address_wins_over_forged_left_entries(self):
        # client forged "6.6.6.6"; the proxy chain appended the real client and itself
        self.assertEqual(_ip("127.0.0.1", "6.6.6.6, 203.0.113.7"), "203.0.113.7")
        self.assertEqual(_ip("127.0.0.1", "6.6.6.6, 203.0.113.7, 172.18.0.2"), "203.0.113.7")
        self.assertEqual(_ip("127.0.0.1", "203.0.113.7, 172.17.0.9, 127.0.0.1"), "203.0.113.7")

    def test_all_hops_trusted_gives_the_leftmost(self):
        self.assertEqual(_ip("127.0.0.1", "172.17.0.9, 127.0.0.1"), "172.17.0.9")

    def test_malformed_header_from_a_trusted_peer_falls_back_to_the_peer(self):
        self.assertEqual(_ip("127.0.0.1", "not-an-ip"), "127.0.0.1")
        self.assertEqual(_ip("127.0.0.1", "203.0.113.7, <script>"), "127.0.0.1")

    def test_ipv6_client_through_a_trusted_proxy(self):
        self.assertEqual(_ip("127.0.0.1", "2001:db8::7"), "2001:db8::7")

    def test_configured_proxy_list_is_respected(self):
        self.assertEqual(_ip("10.9.9.9", "203.0.113.7", trusted="10.0.0.0/8"), "203.0.113.7")
        self.assertEqual(_ip("127.0.0.1", "203.0.113.7", trusted="10.0.0.0/8"), "127.0.0.1")  # loopback no longer trusted
        self.assertEqual(_ip("127.0.0.1", "203.0.113.7", trusted=""), "127.0.0.1")  # empty = never trust

    def test_invalid_config_entries_never_widen_trust(self):
        self.assertEqual(_ip("203.0.113.9", "1.2.3.4", trusted="garbage,also-bad"), "203.0.113.9")

    def test_non_ip_peer_is_used_as_is(self):
        self.assertEqual(_ip("testclient", "1.2.3.4"), "testclient")

    def test_missing_peer(self):
        self.assertIsNone(_ip(None))


class TestIpEndToEnd(unittest.TestCase):
    def setUp(self):
        self.entries: list[dict] = []
        p = patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True)
        p.start()
        self.addCleanup(p.stop)
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        r = APIRouter()

        @r.post("/things")
        async def things():
            return {}

        app.include_router(r)
        self.app = app

    def _post(self, peer, xff=None):
        headers = _auth()
        if xff is not None:
            headers["X-Forwarded-For"] = xff
        TestClient(self.app, client=(peer, 40000)).post("/things", headers=headers)
        return self.entries[-1]["ip_address"]

    def test_spoofed_header_from_an_untrusted_peer_is_not_recorded(self):
        self.assertEqual(self._post("203.0.113.50", "1.2.3.4"), "203.0.113.50")

    def test_header_from_a_trusted_proxy_is_recorded(self):
        self.assertEqual(self._post("127.0.0.1", "203.0.113.7"), "203.0.113.7")

    def test_a_second_forged_header_line_cannot_replace_the_proxys(self):
        # two X-Forwarded-For lines are one comma-joined list, right-most untrusted wins
        client = TestClient(self.app, client=("127.0.0.1", 40000))
        client.post("/things", headers=[("authorization", _auth()["Authorization"]),
                                        ("x-forwarded-for", "203.0.113.7"), ("x-forwarded-for", "6.6.6.6")])
        self.assertEqual(self.entries[-1]["ip_address"], "6.6.6.6")  # last line is the proxy's append; left ones are untrusted


class TestPlainViewThrottle(unittest.TestCase):
    def setUp(self):
        audit_router_mod.reset_view_throttle()
        self.addCleanup(audit_router_mod.reset_view_throttle)
        self.entries: list[dict] = []
        p = patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True)
        p.start()
        self.addCleanup(p.stop)
        app = FastAPI()
        app.add_middleware(AuditMiddleware)
        app.include_router(audit_router_mod.router)
        app.dependency_overrides[audit_router_mod.get_db] = lambda: object()
        self.client = TestClient(app)
        row = dict(id=1, timestamp=datetime(2026, 10, 1, tzinfo=timezone.utc), user_id=ADMIN, username="alice", role="ADMIN",
                   actor_type="user", action="rule.update", resource_type="rule", resource_id="r1", http_method="PUT",
                   path="/x", status_code=200, success=True, ip_address="1.1.1.1", user_agent="ua", request_id="r", details={})
        for name, mock in (("list_entries", AsyncMock(return_value=([row], 1))),
                           ("export_entries", AsyncMock(return_value=([row], False))),
                           ("get_entry", AsyncMock(return_value=row)),
                           ("distinct_filters", AsyncMock(return_value={"actions": [], "resource_types": []}))):
            q = patch.object(service, name, mock)
            q.start()
            self.addCleanup(q.stop)

    def views(self):
        return [e for e in self.entries if e["action"] == "audit.view"]

    def test_repeated_plain_views_are_recorded_once_per_window(self):
        for _ in range(6):
            self.assertEqual(self.client.get("/api/audit-logs", headers=_auth()).status_code, 200)
        self.assertEqual(len(self.views()), 1)
        # paging and non-user filters are still "plain"
        self.client.get("/api/audit-logs", params={"page": 2, "action": "rule.update"}, headers=_auth())
        self.assertEqual(len(self.views()), 1)

    def test_window_expiry_records_again(self):
        with patch("app.audit.router.time.monotonic", return_value=1000.0):
            self.client.get("/api/audit-logs", headers=_auth())
        with patch("app.audit.router.time.monotonic", return_value=1000.0 + 299):
            self.client.get("/api/audit-logs", headers=_auth())
        self.assertEqual(len(self.views()), 1)
        with patch("app.audit.router.time.monotonic", return_value=1000.0 + 301):
            self.client.get("/api/audit-logs", headers=_auth())
        self.assertEqual(len(self.views()), 2)

    def test_each_user_has_their_own_window(self):
        self.client.get("/api/audit-logs", headers=_auth(ADMIN))
        self.client.get("/api/audit-logs", headers=_auth(OTHER_ADMIN))
        self.assertEqual(sorted(str(e["user_id"]) for e in self.views()), sorted([str(ADMIN), str(OTHER_ADMIN)]))

    def test_user_filtered_searches_are_always_recorded(self):
        for _ in range(3):
            self.client.get("/api/audit-logs", params={"user_id": str(uuid.uuid4())}, headers=_auth())
        for _ in range(2):
            self.client.get("/api/audit-logs", params={"username": "bob"}, headers=_auth())
        self.assertEqual(len(self.views()), 5)

    def test_exports_and_detail_views_are_always_recorded(self):
        for _ in range(3):
            self.client.get("/api/audit-logs/export", headers=_auth())
        self.assertEqual(len([e for e in self.entries if e["action"] == "audit.export"]), 3)
        for _ in range(2):
            self.client.get("/api/audit-logs/1", headers=_auth())
        self.assertEqual(len(self.views()), 2)

    def test_filters_endpoint_writes_nothing(self):
        for _ in range(3):
            self.assertEqual(self.client.get("/api/audit-logs/filters", headers=_auth()).status_code, 200)
        self.assertEqual(self.entries, [])

    def test_a_denied_view_attempt_is_still_recorded_every_time(self):
        for _ in range(3):
            self.assertEqual(self.client.get("/api/audit-logs", headers=_auth(uuid.uuid4(), "OPERATOR")).status_code, 403)
        denied = [e for e in self.entries if e["success"] is False]
        self.assertEqual(len(denied), 3)

    def test_window_can_be_disabled(self):
        with patch.object(audit_settings, "view_dedupe_window_seconds", 0):
            for _ in range(3):
                self.client.get("/api/audit-logs", headers=_auth())
        self.assertEqual(len(self.views()), 3)


if __name__ == "__main__":
    unittest.main()
