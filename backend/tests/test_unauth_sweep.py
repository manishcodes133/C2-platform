"""Sweep of formerly unauthenticated endpoints: 401 without a session, 403 for a
non-admin where admin is required, never blocked by auth for a logged-in user,
audit entries for the state-changing ones, and the deliberately public/left-alone
endpoints still behaving as before.

The lists below are generated from the route table before and after the change
(see the task report); the dependency check at the bottom keeps them honest.

Run from backend/:  python -m unittest tests.test_unauth_sweep
"""

import unittest
import uuid

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from unittest.mock import patch

import app.models  # noqa: F401
import app.modules.access_control.models  # noqa: F401
import app.modules.vms.models  # noqa: F401
from app.audit import writer
from app.core.security import create_access_token
from app.deps import get_current_user_claims, require_admin_role

with patch("builtins.print"):
    from app.main import app

# Endpoints that now require any logged-in user.
USER_ENDPOINTS = [
    ("DELETE", "/api/vms/exports/{export_id}"),
    ("GET", "/alerts/calendar"),
    ("GET", "/anti-drone/radar-tracks"),
    ("GET", "/anti-drone/threat"),
    ("GET", "/anti-drone/tracks"),
    ("GET", "/api/access-logs/{log_id}/details"),
    ("GET", "/api/receiver-locations"),
    ("GET", "/api/vms/cameras/{camera_id}"),
    ("GET", "/api/vms/cameras/{camera_id}/ptz/presets"),
    ("GET", "/api/vms/cameras/{camera_id}/ptz/status"),
    ("GET", "/api/vms/cameras/{camera_id}/recordings"),
    ("GET", "/api/vms/cameras/{camera_id}/snapshot"),
    ("GET", "/api/vms/cameras/{camera_id}/status"),
    ("GET", "/api/vms/cameras/{camera_id}/webrtc/ice"),
    ("GET", "/api/vms/dashboard"),
    ("GET", "/api/vms/download"),
    ("GET", "/api/vms/events"),
    ("GET", "/api/vms/exports/{export_id}"),
    ("GET", "/api/vms/groups"),
    ("GET", "/api/vms/hierarchy"),
    ("GET", "/api/vms/hierarchy/management-servers"),
    ("GET", "/api/vms/hierarchy/recording-servers"),
    ("GET", "/mode/status"),
    ("GET", "/radar/dataset"),
    ("GET", "/radar/dataset/summary"),
    ("GET", "/radar/status"),
    ("GET", "/reports/alert-trend"),
    ("GET", "/reports/dashboard-summary"),
    ("GET", "/reports/download/{report_id}"),
    ("GET", "/reports/history"),
    ("GET", "/sop/alert/{alert_id}"),
    ("GET", "/system/metrics"),
    ("GET", "/system/metrics/host"),
    ("PATCH", "/api/vms/cameras/{camera_id}/webrtc/answer"),
    ("POST", "/anti-drone/jammer/activate"),
    ("POST", "/anti-drone/jammer/deactivate"),
    ("POST", "/anti-drone/track/{track_id}/lock"),
    ("POST", "/api/vms/cameras/{camera_id}/playback"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/down"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/down-left"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/down-right"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/home"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/left"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/preset/{preset_id}"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/right"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/stop"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/up"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/up-left"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/up-right"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/zoom-in"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/zoom-out"),
    ("POST", "/api/vms/cameras/{camera_id}/ptz/zoom-stop"),
    ("POST", "/api/vms/cameras/{camera_id}/webrtc/ice"),
    ("POST", "/api/vms/exports"),
    ("POST", "/mode/set"),
    ("POST", "/reports/generate"),
    ("POST", "/reports/generate-download"),
    ("POST", "/reports/preview"),
]

# Endpoints that now require the ADMIN role.
ADMIN_ENDPOINTS = [
    ("DELETE", "/api/vms/configurations/{config_id}"),
    ("DELETE", "/api/vms/mediamtx/paths/{name}"),
    ("DELETE", "/system/dlq"),
    ("GET", "/api/vms/configurations"),
    ("GET", "/api/vms/configurations/{config_id}"),
    ("GET", "/api/vms/mediamtx/health"),
    ("GET", "/api/vms/mediamtx/paths"),
    ("GET", "/api/vms/mediamtx/paths/{name}"),
    ("GET", "/api/vms/provider"),
    ("GET", "/api/vms/providers"),
    ("GET", "/api/vms/test-connection"),
    ("GET", "/radar-tcp/processor"),
    ("GET", "/system/circuit-breakers"),
    ("GET", "/system/db-writer"),
    ("GET", "/system/dlq"),
    ("GET", "/system/multi-sim"),
    ("GET", "/system/sim-client"),
    ("GET", "/ws/gateway/stats"),
    ("PATCH", "/api/vms/cameras/{camera_id}/location"),
    ("POST", "/api/vms/configurations"),
    ("POST", "/api/vms/configurations/{config_id}/test"),
    ("POST", "/api/vms/events"),
    ("POST", "/api/vms/mediamtx/paths"),
    ("POST", "/api/vms/mediamtx/paths/{name}/test"),
    ("POST", "/api/vms/provider/reset"),
    ("POST", "/debug/force-flush"),
    ("POST", "/system/multi-sim/start"),
    ("POST", "/system/multi-sim/stop"),
    ("POST", "/system/sim-client/config"),
    ("PUT", "/api/vms/configurations/{config_id}"),
]

# Still unauthenticated on purpose or awaiting a decision (public by design,
# health probes, dev-only, or caller unknown) — this task did not touch them.
LEFT_UNAUTHENTICATED = [
    ("GET", "/anti-drone/health"),
    ("GET", "/api/debug/check-image-in-response"),
    ("GET", "/api/debug/facechk-fields"),
    ("GET", "/api/debug/facechk-response"),
    ("GET", "/api/test/fetch-facechk-image"),
    ("GET", "/api/vms/health"),
    ("GET", "/api/vms/playback-stream"),
    ("GET", "/debug/db-status"),
    ("GET", "/debug/ingestion-status"),
    ("GET", "/debug/live"),
    ("GET", "/debug/pipeline"),
    ("GET", "/debug/radar-connections"),
    ("GET", "/debug/radar-count"),
    ("GET", "/debug/radar-counts"),
    ("GET", "/debug/radar-db"),
    ("GET", "/debug/radar-status"),
    ("GET", "/debug/recent"),
    ("GET", "/debug/recent-tracks"),
    ("GET", "/debug/ws-status"),
    ("GET", "/health"),
    ("GET", "/healthz"),
    ("GET", "/radar-tcp/health"),
    ("GET", "/readyz"),
    ("GET", "/simulator/scenarios"),
    ("GET", "/simulator/status"),
    ("GET", "/system/health"),
    ("PATCH", "/simulator/config"),
    ("POST", "/api/cameras/stream-auth"),
    ("POST", "/auth/login"),
    ("POST", "/auth/logout"),
    ("POST", "/auth/password-reset/confirm"),
    ("POST", "/auth/password-reset/request"),
    ("POST", "/auth/register"),
    ("POST", "/signal/analyzer/authenticate"),
    ("POST", "/simulator/reset"),
    ("POST", "/simulator/start"),
    ("POST", "/simulator/stop"),
]

# Reads that are safe to execute in a test for the "authorised users get through" check.
SAFE_USER_GETS = [
    "/system/metrics/host",
    "/system/metrics",
    "/mode/status",
]
# Harmless admin endpoints (in-memory diagnostics) that can really run.
SAFE_ADMIN_CALLS = [
    ("GET", "/system/dlq"),
    ("GET", "/system/circuit-breakers"),
    ("GET", "/system/db-writer"),
    ("GET", "/system/sim-client"),
    ("GET", "/system/multi-sim"),
    ("GET", "/ws/gateway/stats"),
    ("POST", "/debug/force-flush"),
    ("DELETE", "/system/dlq"),
]


def _token(role: str, user_id=None) -> dict:
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id or uuid.uuid4()), "role": role})}


def _fill(path: str) -> str:
    out = path
    for name in ("camera_id", "export_id", "config_id", "alert_id", "report_id", "log_id", "track_id", "preset_id", "event_id"):
        out = out.replace("{" + name + "}", str(uuid.uuid4()))
    return out.replace("{name}", "path-x").replace("{version}", "1")


def _deps(route: APIRoute) -> list:
    calls = []

    def walk(dep):
        calls.append(dep.call)
        for d in dep.dependencies:
            walk(d)

    walk(route.dependant)
    return calls


class SweepBase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app, raise_server_exceptions=False)
        cls.routes = {
            (m, r.path): r for r in app.routes if isinstance(r, APIRoute) for m in r.methods - {"HEAD", "OPTIONS"}
        }

    def setUp(self):
        self.entries: list[dict] = []
        p = patch.object(writer, "enqueue", side_effect=lambda e: self.entries.append(e) or True)
        p.start()
        self.addCleanup(p.stop)


class TestRequireAuthentication(SweepBase):
    def test_lists_match_the_route_table(self):
        for method, path in USER_ENDPOINTS:
            self.assertIn(get_current_user_claims, _deps(self.routes[(method, path)]), f"{method} {path}")
        for method, path in ADMIN_ENDPOINTS:
            self.assertIn(require_admin_role, _deps(self.routes[(method, path)]), f"{method} {path}")

    def test_unauthenticated_requests_get_401(self):
        for method, path in USER_ENDPOINTS + ADMIN_ENDPOINTS:
            r = self.client.request(method, _fill(path))
            self.assertEqual(r.status_code, 401, f"{method} {path} -> {r.status_code}")
        self.assertEqual(self.entries, [])  # unauthenticated 401s are not logged

    def test_invalid_token_gets_401(self):
        for method, path in (USER_ENDPOINTS + ADMIN_ENDPOINTS)[:10]:
            r = self.client.request(method, _fill(path), headers={"Authorization": "Bearer not.a.token"})
            self.assertEqual(r.status_code, 401, f"{method} {path}")

    def test_non_admin_gets_403_on_every_admin_endpoint_and_nothing_runs(self):
        for role in ("OPERATOR", "VIEWER"):
            for method, path in ADMIN_ENDPOINTS:
                r = self.client.request(method, _fill(path), headers=_token(role))
                self.assertEqual(r.status_code, 403, f"{role} {method} {path} -> {r.status_code}")

    def test_logged_in_user_is_not_blocked_on_safe_reads(self):
        for path in SAFE_USER_GETS:
            r = self.client.get(path, headers=_token("OPERATOR"))
            self.assertNotIn(r.status_code, (401, 403), path)

    def test_admin_runs_the_harmless_admin_endpoints(self):
        for method, path in SAFE_ADMIN_CALLS:
            r = self.client.request(method, path, headers=_token("ADMIN"))
            self.assertEqual(r.status_code, 200, f"{method} {path} -> {r.status_code} {r.text[:120]}")

    def test_operator_cannot_run_the_admin_endpoints_but_can_use_the_user_ones(self):
        self.assertEqual(self.client.get("/system/dlq", headers=_token("OPERATOR")).status_code, 403)
        self.assertNotEqual(self.client.get("/system/metrics/host", headers=_token("OPERATOR")).status_code, 403)


class TestAuditOfStateChangingEndpoints(SweepBase):
    def test_admin_actions_are_attributed_and_named(self):
        admin = uuid.uuid4()
        for method, path, action in (
            ("POST", "/debug/force-flush", "system.force_flush"),
            ("DELETE", "/system/dlq", "system.dlq_clear"),
        ):
            self.entries.clear()
            r = self.client.request(method, path, headers=_token("ADMIN", admin))
            self.assertEqual(r.status_code, 200, path)
            (e,) = self.entries
            self.assertEqual((e["action"], e["user_id"], e["role"], e["success"], e["actor_type"]),
                             (action, admin, "ADMIN", True, "user"), path)
            self.assertEqual((e["http_method"], e["path"]), (method, path))

    def test_denied_attempts_are_recorded_as_failed(self):
        who = uuid.uuid4()
        r = self.client.post("/debug/force-flush", headers=_token("OPERATOR", who))
        self.assertEqual(r.status_code, 403)
        (e,) = self.entries
        self.assertEqual((e["action"], e["user_id"], e["status_code"], e["success"]), ("system.force_flush", who, 403, False))

    def test_every_state_changing_endpoint_has_an_audit_name(self):
        from app.audit.actions import ROUTE_ACTIONS, generic_action

        for method, path in USER_ENDPOINTS + ADMIN_ENDPOINTS:
            if method == "GET":
                continue
            action, resource, _ = ROUTE_ACTIONS.get((method, path)) or generic_action(method, path)
            self.assertTrue(action and resource, f"{method} {path}")


class TestLeftAloneAndPublic(SweepBase):
    def test_public_endpoints_still_public(self):
        for path in ("/health", "/healthz"):
            self.assertEqual(self.client.get(path).status_code, 200, path)

    def test_login_is_still_public(self):
        r = self.client.post("/auth/login", json={"username": "nobody-xyz", "password": "Not-A-Password-1!"})
        self.assertIn(r.status_code, (401, 429))  # reaches the handler (bad credentials), not an auth wall

    def test_left_endpoints_were_not_changed(self):
        for method, path in LEFT_UNAUTHENTICATED:
            deps = _deps(self.routes[(method, path)])
            self.assertNotIn(get_current_user_claims, deps, f"{method} {path}")
            self.assertNotIn(require_admin_role, deps, f"{method} {path}")


if __name__ == "__main__":
    unittest.main()
