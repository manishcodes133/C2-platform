"""Shared harness for the VMS / native-camera integration tests.

Set NATIVE_CAMERA_TEST_DATABASE_URL to a loopback PostgreSQL database named
``native_camera_test`` (PostGIS installed), for example:

    postgresql+asyncpg://USER:PASSWORD@localhost:5432/native_camera_test

Never point it at an application database: the harness drops and recreates the
tables it uses. Every destructive statement first re-checks
``current_database()``. Without the variable, the dependent tests are skipped.

Import this module BEFORE any ``app`` module, and run these test modules in
their own process: the harness points the app settings at the test database.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Callable, Optional

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEST_DB_NAME = "native_camera_test"
RAW_URL = os.environ.get("NATIVE_CAMERA_TEST_DATABASE_URL", "")
SKIP_REASON = (
    "Set NATIVE_CAMERA_TEST_DATABASE_URL to a loopback database named native_camera_test"
)
MEDIAMTX_TEST_API = "http://mediamtx.test"
MEDIAMTX_TEST_WEBRTC = "http://webrtc.test:8889"


def _validated_url():
    from sqlalchemy.engine import make_url

    url = make_url(RAW_URL)
    if url.database != TEST_DB_NAME or url.host not in ("127.0.0.1", "localhost"):
        raise RuntimeError("Tests require a loopback database named native_camera_test")
    return url


if RAW_URL:
    _url = _validated_url()
    # Point every app-level setting at the disposable database before app imports.
    os.environ["DATABASE_URL"] = _url.set(drivername="postgresql+asyncpg").render_as_string(hide_password=False)
    os.environ["SYNC_DATABASE_URL"] = _url.set(drivername="postgresql+psycopg2").render_as_string(hide_password=False)
    # A saved database configuration would override DATABASE_URL; use an empty directory.
    os.environ["C2_DATABASE_CONFIG_DIR"] = tempfile.mkdtemp(prefix="c2-native-test-")
    os.environ["SECRET_KEY"] = "native-camera-test-secret-key-0123456789abcdef"
    os.environ["VMS_ENCRYPTION_KEY"] = "native-camera-test-encryption-passphrase"
    os.environ["MEDIAMTX_API_SECRET"] = "m" * 48
    os.environ["MEDIAMTX_API_URL"] = MEDIAMTX_TEST_API
    os.environ["MEDIAMTX_WEBRTC_URL"] = MEDIAMTX_TEST_WEBRTC
    os.environ["MEDIAMTX_ENABLED"] = "true"
    os.environ["MEDIAMTX_AUTO_REGISTER"] = "true"
    os.environ["ENVIRONMENT"] = "development"
    os.environ["MQTT_ENABLED"] = "false"


# ─── Database ─────────────────────────────────────────────────────────────────

def required_tables():
    """Tables the VMS camera code paths touch, plus everything they reference."""
    from app.database import Base
    import app.models as m
    import app.modules.vms.models as vm

    seeds = [
        m.Asset, m.Alert, m.SopInstance, m.SopStepInstance, m.AssetEvent,
        m.AssetLiveStatus, m.AssetPosition, m.VMSCamera, m.VMSCameraGroup,
        m.VMSConfiguration, vm.VMSCameraEvent, vm.VMSSnapshot,
        vm.VMSRecordingExport, vm.VMSIncident, vm.VMSIncidentNote,
        vm.VMSIncidentCamera, vm.VMSIncidentEvent, vm.VMSUserCameraPermission,
    ]
    pending = [model.__table__ for model in seeds]
    seen: dict[str, Any] = {}
    while pending:
        table = pending.pop()
        if table.name in seen:
            continue
        seen[table.name] = table
        for fk in table.foreign_keys:
            pending.append(fk.column.table)
    order = [t for t in Base.metadata.sorted_tables if t.name in seen]
    return order


def assert_test_database(conn) -> None:
    name = conn.exec_driver_sql("SELECT current_database()").scalar()
    if name != TEST_DB_NAME:
        raise RuntimeError(f"Refusing to modify database {name!r}")


def sync_engine():
    from sqlalchemy import create_engine

    return create_engine(_validated_url().set(drivername="postgresql+psycopg2"))


def async_engine():
    from sqlalchemy.ext.asyncio import create_async_engine

    return create_async_engine(_validated_url().set(drivername="postgresql+asyncpg"))


NATIVE_COLUMNS = ("source_username", "source_password_encrypted")
NATIVE_INDEX = "uq_vms_cameras_native_camera_id"


def rebuild_schema(engine, *, migrated: bool = True) -> None:
    """Drop and recreate the harness tables in native_camera_test.

    ``migrated=False`` removes the native-camera columns and index afterwards,
    reproducing a database that has not applied the native-camera migration.
    """
    from app.database import Base

    tables = required_tables()
    with engine.begin() as conn:
        assert_test_database(conn)
        conn.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS postgis")
        for table in reversed(tables):
            conn.exec_driver_sql(f'DROP TABLE IF EXISTS "{table.name}" CASCADE')
        Base.metadata.create_all(conn, tables=tables)
        if not migrated:
            conn.exec_driver_sql(f"DROP INDEX IF EXISTS {NATIVE_INDEX}")
            for column in NATIVE_COLUMNS:
                conn.exec_driver_sql(f"ALTER TABLE vms_cameras DROP COLUMN IF EXISTS {column}")


def vms_camera_columns(engine) -> set[str]:
    with engine.connect() as conn:
        assert_test_database(conn)
        rows = conn.exec_driver_sql(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='vms_cameras'"
        ).all()
    return {r[0] for r in rows}


# ─── Fake MediaMTX (v3 control API) ───────────────────────────────────────────

class FakeMediaMTX:
    """Stateful stand-in for the MediaMTX v3 control API.

    Mirrors the behaviour MediaMTXManager relies on: add returns 400 "path already
    exists" for duplicates, patch/delete return 404 for unknown paths. Every
    request is recorded as (method, path_name) for assertions.
    """

    def __init__(self):
        self.paths: dict[str, dict] = {}
        self.requests: list[tuple[str, str, Optional[dict]]] = []
        self.fail: dict[tuple[str, str], int] = {}
        self.ready: set[str] = set()
        self.reachable = True

    # Helpers ------------------------------------------------------------------
    def seed(self, name: str, source: str) -> None:
        self.paths[name] = {"name": name, "source": source, "sourceOnDemand": True}

    def restart(self) -> None:
        """MediaMTX keeps API-added paths in memory only."""
        self.paths.clear()
        self.ready.clear()

    def writes(self) -> list[tuple[str, str]]:
        return [(m, n) for (m, n, _b) in self.requests if m in ("add", "patch", "delete")]

    def touched(self, name: str) -> list[str]:
        return [m for (m, n, _b) in self.requests if n == name]

    def clear_log(self) -> None:
        self.requests.clear()

    # Transport ----------------------------------------------------------------
    def handler(self, request: httpx.Request) -> httpx.Response:
        if not self.reachable:
            raise httpx.ConnectError("MediaMTX unreachable", request=request)
        path = request.url.path
        body = json.loads(request.content) if request.content else None

        def name_after(prefix: str) -> str:
            return path[len(prefix):]

        if request.method == "POST" and path.startswith("/v3/config/paths/add/"):
            name = name_after("/v3/config/paths/add/")
            self.requests.append(("add", name, body))
            if ("add", name) in self.fail:
                return httpx.Response(self.fail[("add", name)], json={"error": "forced failure"})
            if name in self.paths:
                return httpx.Response(400, json={"status": "error", "error": "path already exists"})
            self.paths[name] = {"name": name, **(body or {})}
            return httpx.Response(200)
        if request.method == "PATCH" and path.startswith("/v3/config/paths/patch/"):
            name = name_after("/v3/config/paths/patch/")
            self.requests.append(("patch", name, body))
            if ("patch", name) in self.fail:
                return httpx.Response(self.fail[("patch", name)], json={"error": "forced failure"})
            if name not in self.paths:
                return httpx.Response(404, json={"error": "path configuration not found"})
            self.paths[name].update(body or {})
            return httpx.Response(200)
        if request.method == "POST" and path.startswith("/v3/config/paths/delete/"):
            name = name_after("/v3/config/paths/delete/")
            self.requests.append(("delete", name, None))
            if ("delete", name) in self.fail:
                return httpx.Response(self.fail[("delete", name)], json={"error": "forced failure"})
            if name not in self.paths:
                return httpx.Response(404, json={"error": "path configuration not found"})
            del self.paths[name]
            return httpx.Response(200)
        if request.method == "GET" and path == "/v3/paths/list":
            self.requests.append(("list", "*", None))
            items = [
                {"name": n, "source": {"type": "rtspSource", "id": ""}, "ready": n in self.ready,
                 "readers": [], "bytesReceived": 0}
                for n in self.paths
            ]
            return httpx.Response(200, json={"itemCount": len(items), "pageCount": 1, "items": items})
        if request.method == "GET" and path.startswith("/v3/paths/get/"):
            name = name_after("/v3/paths/get/")
            self.requests.append(("get", name, None))
            if name not in self.paths:
                return httpx.Response(404, json={"error": "path not found"})
            return httpx.Response(200, json={"name": name, "source": {"type": "rtspSource"},
                                             "ready": name in self.ready, "readers": [], "bytesReceived": 0})
        if request.method == "GET" and path == "/v3/config/paths/list":
            self.requests.append(("config_list", "*", None))
            items = [dict(v) for v in self.paths.values()]
            return httpx.Response(200, json={"itemCount": len(items), "pageCount": 1, "items": items})
        if request.method == "GET" and path.startswith("/v3/config/paths/get/"):
            name = name_after("/v3/config/paths/get/")
            self.requests.append(("config_get", name, None))
            if name not in self.paths:
                return httpx.Response(404, json={"error": "path configuration not found"})
            return httpx.Response(200, json=dict(self.paths[name]))
        return httpx.Response(404, json={"error": f"unhandled {request.method} {path}"})


def install_fake_mediamtx(fake: FakeMediaMTX):
    """Make every MediaMTX caller use ``fake``. Returns the manager singleton."""
    from app.modules.vms.config import MediaMTXConfig
    from app.modules.vms.services import mediamtx_manager as mm
    from app.modules.vms.services import stream_service as ss

    manager = mm.MediaMTXManager(MediaMTXConfig(
        api_url=MEDIAMTX_TEST_API, webrtc_url=MEDIAMTX_TEST_WEBRTC,
        enabled=True, auto_register=True,
    ))
    manager._client = httpx.AsyncClient(
        base_url=MEDIAMTX_TEST_API,
        transport=httpx.MockTransport(fake.handler),
        auth=("c2-api", "m" * 48),
    )
    mm._mediamtx_manager = manager
    ss._stream_service = None
    return manager


def uninstall_fake_mediamtx():
    from app.modules.vms.services import mediamtx_manager as mm
    from app.modules.vms.services import stream_service as ss

    mm._mediamtx_manager = None
    ss._stream_service = None


# ─── Fake VMS providers ───────────────────────────────────────────────────────

class FakeProvider:
    """Provider adapter stand-in returning fixed provider-shaped data."""

    def __init__(self, provider_name: str, cameras: list[dict] | None = None):
        self.provider_name = provider_name
        self.cameras = cameras or []
        self.statuses: list[dict] = []
        self.live_calls: list[str] = []

    async def get_cameras(self):
        return [dict(c) for c in self.cameras]

    async def get_cameras_with_details(self):
        return [dict(c) for c in self.cameras]

    async def get_all_status(self):
        return list(self.statuses)

    async def get_events(self, *_args, **_kwargs):
        return []

    async def get_live_stream(self, camera_id: str, **_kwargs):
        self.live_calls.append(camera_id)
        if self.provider_name == "milestone":
            return {"provider": "milestone", "camera_id": camera_id, "session_id": "sess-1",
                    "offer_sdp": "v=0\r\n", "ice_servers": [], "protocol": "WebRTC"}
        return {"camera_id": camera_id, "stream_url": f"rtsp://10.0.0.6:8801/{camera_id}", "protocol": "RTSP"}


class ProviderRegistry:
    """Patch target for VMSProviderFactory.get_or_create: config id -> FakeProvider."""

    def __init__(self):
        self.by_config: dict[str, FakeProvider] = {}

    def get_or_create(self, config) -> FakeProvider:
        return self.by_config[str(config.id)]


class RedisCatalog:
    """In-memory replacement for the CameraService Redis catalog helpers.

    ``patches()`` returns plain functions so they bind as CameraService methods.
    """

    def __init__(self):
        self.store: dict[str, list[dict]] = {}

    def patches(self):
        store = self.store

        async def _store(_service, scope_key: str, cameras: list[dict]) -> bool:
            store[scope_key] = [dict(c) for c in cameras]
            return True

        async def _get(_service, scope_key: str):
            return store.get(scope_key)

        return _store, _get


def row_snapshot(engine, camera_id) -> dict:
    """Every persisted column of one vms_cameras row (for unchanged-row assertions)."""
    with engine.connect() as conn:
        assert_test_database(conn)
        row = conn.exec_driver_sql(
            "SELECT * FROM vms_cameras WHERE id = %(id)s", {"id": str(camera_id)}
        ).mappings().one()
    return dict(row)


__all__ = [
    "RAW_URL", "SKIP_REASON", "TEST_DB_NAME", "MEDIAMTX_TEST_WEBRTC",
    "FakeMediaMTX", "FakeProvider", "ProviderRegistry", "RedisCatalog",
    "async_engine", "sync_engine", "rebuild_schema", "install_fake_mediamtx",
    "uninstall_fake_mediamtx", "row_snapshot", "vms_camera_columns",
    "NATIVE_COLUMNS", "NATIVE_INDEX",
]
