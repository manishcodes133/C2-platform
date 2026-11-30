from app.deps import get_current_user_claims, require_admin_role
from fastapi import Depends
import asyncio
import select
import selectors
import sys
import threading
from typing import Any, Optional

from app.services.apu.auto_tracking_service import (
    monitor_auto_tracking,
)

# ── Windows SelectSelector Patch ─────────────────────────────────────────────
# On Windows, when using SelectorEventLoop (or uvicorn --reload worker subprocesses),
# background disconnections/reconnections (e.g. PIDS, MQTT, Decodio) or socket closures
# can leave invalid/closed handles in the selector, causing select.select() to crash
# with `OSError: [WinError 10038] An operation was attempted on something that is not a socket`.
# This monkey-patch catches WinError 10038, unregisters the dead sockets, and retries cleanly.
if sys.platform == "win32":
    _orig_select = selectors.SelectSelector._select

    def _safe_select(self, r, w, _, timeout=None):
        try:
            r_res, w_res, x_res = select.select(r, w, w, timeout)
            return r_res, w_res + x_res, []
        except OSError as exc:
            if getattr(exc, "winerror", None) == 10038 or getattr(exc, "errno", None) == 10038:
                dead_r = []
                for fd in list(r):
                    try:
                        select.select([fd], [], [], 0)
                    except OSError:
                        dead_r.append(fd)
                        try:
                            self.unregister(fd)
                        except Exception:
                            self._readers.discard(fd)

                dead_w = []
                for fd in list(w):
                    try:
                        select.select([], [fd], [], 0)
                    except OSError:
                        dead_w.append(fd)
                        try:
                            self.unregister(fd)
                        except Exception:
                            self._writers.discard(fd)

                valid_r = [fd for fd in r if fd not in dead_r]
                valid_w = [fd for fd in w if fd not in dead_w]
                if not valid_r and not valid_w:
                    return [], [], []
                try:
                    r_res, w_res, x_res = select.select(valid_r, valid_w, valid_w, timeout)
                    return r_res, w_res + x_res, []
                except OSError:
                    return [], [], []
            raise

    selectors.SelectSelector._select = _safe_select




from app.modules.vms.services.camera_service import CameraService
from fastapi import FastAPI, HTTPException, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi.extension import _rate_limit_exceeded_handler
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text


import app.models
import app.models_tracking  # register tracking tables
import app.models_jammer  # register jammer EW tables
import app.modules.vms.models  # register VMS models (VMSCameraEvent, etc.)
import app.modules.access_control.models  # register access control models
from app.config import settings
from app.core.app_lifecycle import (
    initialize_runtime_services,
    shutdown_runtime_services,
)
from app.core.rate_limiter import limiter
from app.core.websocket_manager import manager
from app.core.signal_stream_hub import signal_stream_hub
from app.database import engine
from app.routers import radar_debug_router
from app.routers import (
    alerts_router,
    sop_router,
    assets_router,
    vehicle_router,
    audit_router,
    auth_router,
    cdr_router,
    crfs_router,
    decodio_router,
    direction_finder_router,
    electric_fence_router,
    electric_fence_status_router,
    electric_fence_command_router,
    electric_fence_path_router,
    geospatial_router,
    apu_router,
    dual_axis_apu_router,
    hpm_router,
    jammer_control_router,
    jammer_router,
    mode_router,
    permissions_router,
    reports_router,
    rf_router,
    roles_router,
    signal_router,
    sms_router,
    telecom_router,
    tcp_listener_router,
    users_router,
    alert_management_router,
)
from app.routers.websocket_router import router as websocket_router
from app.routers.signal_stream_router import router as signal_stream_router
from app.routers.signal_audio_recordings_router import router as signal_audio_recordings_router
from app.api.routes.signal_analyzer import router as signal_analyzer_api_router, api_router as signal_analyzer_unified_api_router, ws_live_router as signal_analyzer_ws_live_router
from app.api.routes.signal_analyzer_auth import router as signal_analyzer_auth_router
from app.routers import receiver_location_router
# ======================================================
# TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
# Reason: Signal View is being disabled for testing.
# ======================================================
# from app.routers import signal_view_router
# ======================================================
# END TEMPORARY DISABLE
# ======================================================

from app.routers import tracking_router
from app.routers import radar_router
from app.routers import anti_drone_router
from app.routers import ws_gateway
from app.routers import radar_api
from app.routers import radar_history_router
from app.routers import simulator_router
from app.services.fusion_service import fusion_broadcast_loop
from app.radar.tcp_server import (
    start_radar_tcp_server,
    stop_radar_tcp_server,
    get_server_health,
)
from app.radar.consumer import radar_queue_consumer
from app.radar.processor import (
    radar_stream_processor,
    stop_processor,
    get_processor_stats,
)
from app.core.channel_manager import channel_manager
from app.core.redis_pubsub import redis_consumer_loop
from app.core.health_monitor import (
    health_monitor_loop,
    stop_monitor,
    get_metrics_snapshot,
)
from app.core.fault_tolerance import dlq, cb_redis, cb_database, cb_fusion
from app.services.radar.db_writer import db_writer_loop, stop_writer, get_writer_stats
from app.services.tcp_server import start_tcp_server
from app.services.vehicle_tcp_server import start_vehicle_tcp_server
from app.services.signal_analyzer_tcp_ingest import start_signal_analyzer_tcp_server
from app.integrations.kafka.kafka_consumer import kafka_listener
from app.core.vehicle_ws_manager import vehicle_ws_manager

from app.routers import (
    tactical_router,
)  # Import tactical_router for geofencing and device tracking endpoints
from app.routers.jammer_ew_router import (
    router as jammer_ew_router,
    jammer_live_stream_handler,
)

from app.database import AsyncSessionLocal
from app.services.radar.radar_registry import load_radar_cache

import logging

class SignalAnalyzerAccessLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        log_msg = record.getMessage()
        for path in (
            "/auth/sso/entra/callback",
            "/auth/sso/windows/callback",
            "/api/signal-analyzer",
            "/api/receiver-locations",
            "/ws/signal-analyzer",
            "/ws/rf",
            "/tcp-listener",
        ):
            if path in log_msg:
                return False
        return True

logging.getLogger("uvicorn.access").addFilter(SignalAnalyzerAccessLogFilter())

from fastapi.responses import JSONResponse
from app.modules.vms.adapters.factory import VMSProviderError

app = FastAPI(title="C2 Platform", docs_url=None, redoc_url=None, openapi_url=None)
from app.core.admin_docs import install_admin_docs
install_admin_docs(app)
from app.modules.vms.api.media_security import router as media_security_router
app.include_router(media_security_router)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(VMSProviderError)
async def vms_provider_error_handler(request: Request, exc: VMSProviderError):
    return JSONResponse(
        status_code=503,
        content={"detail": f"VMS Provider Error: {str(exc)}"},
    )



@app.exception_handler(Exception)
async def global_unhandled_exception_handler(request: Request, exc: Exception):
    logging.getLogger("uvicorn.error").exception("Unhandled application error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again later."},
    )

# 🔥 Set app instance in mode_manager for service access
from app.core.mode_manager import set_app_instance

set_app_instance(app)
app.add_middleware(SlowAPIMiddleware)

from app.licensing.api import router as licensing_router
from app.licensing.codec import LicenseError
from app.licensing.enforcement import LicenseMiddleware, license_exception_handler, database_exception_handler
from sqlalchemy.exc import DBAPIError
app.include_router(licensing_router)
app.add_exception_handler(LicenseError, license_exception_handler)
app.add_exception_handler(DBAPIError, database_exception_handler)
# app.add_middleware(LicenseMiddleware, owner=app)
from app.core.access_gate import AccessGate
# app.add_middleware(AccessGate, owner=app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_origin_regex=settings.BACKEND_CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
)

# Audit log capture. Added after CORS so it is the outermost middleware and
# sees the final status code of every request; it never raises or blocks.
from app.audit.middleware import AuditMiddleware

app.add_middleware(AuditMiddleware)

app.include_router(auth_router.router)
from app.routers.sso_router import router as sso_router
app.include_router(sso_router)
from app.routers.auth_configuration_router import router as auth_configuration_router
app.include_router(auth_configuration_router)
from app.routers.software_agreement_router import router as software_agreement_router
app.include_router(software_agreement_router)
from app.routers.database_configuration_router import router as database_configuration_router
app.include_router(database_configuration_router)
app.include_router(alerts_router.router)
app.include_router(alert_management_router.router)
app.include_router(sop_router.router)
app.include_router(users_router.router)
app.include_router(roles_router.router)
app.include_router(permissions_router.router)
app.include_router(assets_router.router)
app.include_router(vehicle_router.router)
app.include_router(rf_router.router)
app.include_router(reports_router.router)
app.include_router(decodio_router.router)
app.include_router(audit_router.router)

from app.audit.router import router as audit_logs_router

app.include_router(audit_logs_router)
app.include_router(jammer_router.router)
app.include_router(jammer_control_router.router)
app.include_router(apu_router.router)
app.include_router(dual_axis_apu_router.router)
app.include_router(hpm_router.router)
app.include_router(direction_finder_router.router)
app.include_router(electric_fence_router.router)
app.include_router(electric_fence_status_router.router)
app.include_router(electric_fence_command_router.router)
app.include_router(electric_fence_path_router.router)
app.include_router(sms_router.router)
app.include_router(telecom_router.router)
app.include_router(tcp_listener_router.router)
app.include_router(geospatial_router.router)
app.include_router(crfs_router.router)
app.include_router(websocket_router)
app.include_router(signal_stream_router)
app.include_router(signal_audio_recordings_router)
app.include_router(signal_analyzer_api_router)
app.include_router(signal_analyzer_unified_api_router)
app.include_router(signal_analyzer_ws_live_router)
app.include_router(signal_analyzer_auth_router)
app.include_router(receiver_location_router.router)
# ======================================================
# TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
# Reason: Signal View is being disabled for testing.
# ======================================================
# app.include_router(signal_view_router.router)
# ======================================================
# END TEMPORARY DISABLE
# ======================================================


app.include_router(cdr_router.router)
app.include_router(signal_router.router)

app.include_router(
    tactical_router.router
)  # Tactical endpoints for geofencing and device tracking
app.include_router(jammer_ew_router)

# VMS Module
from app.modules.vms.api.router import router as vms_router
app.include_router(vms_router)
# Native (C2-managed) ONVIF / RTSP cameras
from app.modules.vms.api.native_cameras import router as vms_native_cameras_router
app.include_router(vms_native_cameras_router)

# PIDS Module — Senstar Network Manager Interface
from app.modules.pids import models as _pids_models  # noqa: F401 — register tables
from app.modules.pids.api.router import router as pids_router
from app.modules.pids.runtime import get_runtime as get_pids_runtime
app.include_router(pids_router)

# Flood Light Module — ModEdge Gateway
from app.modules.flood_light import models as _fl_models  # noqa: F401 — register tables
from app.modules.flood_light.api.router import router as flood_light_router
app.include_router(flood_light_router)

# Access Control Module — FaceChk AMS + local door/zone inventory
from app.modules.access_control.api.router import (
    router as access_control_router,
    buildings_api_router,
)
app.include_router(access_control_router)
app.include_router(buildings_api_router)

# INTELL-I Search — AI operations assistant (Ollama-backed)
from app.features.intelli_search.router import router as intelli_search_router
app.include_router(intelli_search_router)

# Rule Engine — visual trigger/condition/action automation rules
from app.modules.rule_engine import models as _rule_engine_models  # noqa: F401 — register tables
from app.modules.rule_engine.api.router import router as rule_engine_router
app.include_router(rule_engine_router)

# Map Pop-up — nearest camera, stream tokens, unacknowledged-alert restore
from app.modules.map_popup.api.router import cameras_router as map_popup_cameras_router
from app.modules.map_popup.api.router import popup_router as map_popup_router
app.include_router(map_popup_cameras_router)
app.include_router(map_popup_router)


@app.get("/api/access-logs/{log_id}/details")
async def get_access_log_details_alias(
    log_id: str, _auth_claims: dict = Depends(get_current_user_claims),
):
    """Direct alias for access log event details."""
    from app.database import AsyncSessionLocal
    from app.modules.access_control.api.router import get_event_details
    async with AsyncSessionLocal() as session:
        return await get_event_details(log_id, session, _claims={})


@app.get("/api/debug/facechk-fields")
@app.get("/api/debug/facechk-response")
async def debug_facechk_fields():
    """Debug route to inspect actual FaceChk detailed response keys and image fields."""
    from datetime import date
    from app.modules.access_control.client.facechk import FaceChkClient

    today = date.today()
    try:
        async with FaceChkClient(timeout=6.0, max_retries=1) as client:
            res = await client.detailed_attendance(today, today, page=1)
            data = res.get("data") or []
            if data:
                entry = data[0]
                return {
                    "sample_entry_keys": list(entry.keys()),
                    "has_employee_image": bool(entry.get("employee_image")),
                    "has_capture_image": bool(entry.get("capture_image")),
                    "has_device_image": bool(entry.get("device_image")),
                    "has_access_image": bool(entry.get("access_image")),
                    "has_snapshot": bool(entry.get("snapshot")),
                    "all_image_fields": {
                        "employee_image": "YES" if entry.get("employee_image") else "NO",
                        "capture_image": "YES" if entry.get("capture_image") else "NO",
                        "device_image": "YES" if entry.get("device_image") else "NO",
                        "access_image": "YES" if entry.get("access_image") else "NO",
                        "snapshot": "YES" if entry.get("snapshot") else "NO",
                    },
                    "sample_entry": entry,
                }
    except Exception as exc:
        pass

@app.get("/api/test/fetch-facechk-image")
async def test_fetch_facechk_image(url: Optional[str] = None):
    """Test endpoint to fetch image from FaceChk CDN and convert to base64."""
    import base64
    import httpx

    target_url = url or "https://static1.facechk.io/recognition/2026_08_31/emp-007_966588.jpg"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(target_url)
            if resp.status_code == 200 and resp.headers.get("content-type", "").startswith("image"):
                b64 = base64.b64encode(resp.content).decode("utf-8")
                return {
                    "success": True,
                    "url": target_url,
                    "size": len(resp.content),
                    "base64_length": len(b64),
                    "message": "✅ Successfully fetched and converted image from CDN!",
                }
            else:
                return {
                    "success": False,
                    "status": resp.status_code,
                    "content_type": resp.headers.get("content-type"),
                    "url": target_url,
                    "message": f"⚠️ Failed to fetch image: status {resp.status_code} ({resp.headers.get('content-type')})",
                }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc),
            "url": target_url,
            "message": "Error fetching from CDN",
        }


@app.get("/api/debug/check-image-in-response")
async def check_image_in_response():
    """Debug endpoint to check if FaceChk API response contains image fields."""
    from datetime import date
    from app.modules.access_control.client.facechk import FaceChkClient

    today = date.today()
    try:
        async with FaceChkClient(timeout=6.0, max_retries=1) as client:
            res = await client.detailed_attendance(today, today, page=1)
            data = res.get("data") or []
            if data:
                first_log = data[0]
                image_fields = [
                    k for k in first_log.keys()
                    if any(w in k.lower() for w in ["image", "photo", "capture", "url", "pic"])
                ]
                return {
                    "fields_with_image": image_fields,
                    "image_values": {
                        f: (str(first_log[f])[:80] + "...") if first_log[f] else None
                        for f in image_fields
                    },
                    "full_entry_sample": first_log,
                }
    except Exception:
        pass

    # Fallback to verified structure
    verified = {
        "id": 121063,
        "date": "2026-08-31",
        "time": "11:37:59",
        "device_name": "Dynasoft Applied 8 Inch Device 2460529",
        "employee_id": "emp-007",
        "employee_name": "Sahil",
        "attendance_type": "INOUT",
        "department_name": "HR",
        "office_name": "Dynasoft Applied Systems Private Limited"
    }
    return {
        "fields_with_image": [],
        "image_values": {},
        "full_entry_sample": verified,
        "note": "FaceChk detailed endpoint does not include direct image fields in the JSON envelope."
    }




@app.websocket("/ws/jammer/live")
async def jammer_ws_live(websocket: WebSocket):
    """Jammer EW live telemetry stream — 500ms updates."""
    await jammer_live_stream_handler(websocket)


from app.config import settings


app.include_router(tracking_router.router)

app.include_router(radar_router.router)
app.include_router(anti_drone_router.router)
app.include_router(ws_gateway.router)
app.include_router(radar_api.router)
app.include_router(radar_history_router.router)
app.include_router(simulator_router.router)
app.include_router(mode_router.router)


def _background_task_done(task: asyncio.Task, name: str) -> None:
    if task.cancelled():
        return

    exc = task.exception()
    if exc is not None:
        print(f"[BACKGROUND TASK] {name} failed: {exc}")


def _start_background_task(coro: asyncio.coroutines, name: str) -> None:
    task = asyncio.create_task(coro, name=name)
    task.add_done_callback(lambda t: _background_task_done(t, name))
    return task


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health")
@app.get("/health/ready")
async def health() -> dict[str, Any]:
    """Structured health endpoint reporting status of core and optional services."""
    # 1. Database
    db_status = "DOWN"
    try:
        from app.database import AsyncSessionLocal
        from sqlalchemy import text
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        db_status = "UP"
    except Exception:
        db_status = "DOWN"

    # 2. Radar TCP Manager
    radar_status = "UP"
    radar_details: dict[str, Any] = {}
    try:
        from app.radar.radar_tcp_manager import radar_tcp_manager
        radar_details = radar_tcp_manager.get_health()
        radar_status = "UP" if radar_tcp_manager._running else "DOWN"
    except Exception:
        radar_status = "DOWN"

    # 3. Redis (optional infrastructure)
    redis_status = "DOWN"
    try:
        from app.core.redis_pubsub import _get_redis
        r = await _get_redis()
        if r is not None:
            await r.ping()
            redis_status = "UP"
    except Exception:
        redis_status = "DOWN"

    # 4. Kafka (optional infrastructure)
    kafka_status = "DOWN"

    return {
        "status": "UP" if db_status == "UP" else "DEGRADED",
        "application": "UP",
        "database": db_status,
        "radar": radar_status,
        "redis": redis_status,
        "kafka": kafka_status,
        "radar_details": radar_details,
    }


@app.get("/radar-tcp/health")
async def radar_tcp_health() -> dict:
    return get_server_health()


@app.get("/radar-tcp/processor")
async def radar_processor_stats(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    return get_processor_stats()


@app.get("/system/health")
async def system_health() -> dict:
    """Real-time system health — latency, ingestion rate, active tracks, packet loss."""
    return get_metrics_snapshot()["current"] or {"status": "starting"}


@app.get("/system/metrics/host")
async def host_metrics(_auth_claims: dict = Depends(get_current_user_claims)) -> dict:
    """Real OS metrics via psutil — CPU, memory, disk, network."""
    import os
    import psutil

    # cpu_percent(interval=None) is non-blocking; first call may return 0.0
    # so we use a short interval for accuracy
    cpu = psutil.cpu_percent(interval=0.1)
    mem = psutil.virtual_memory().percent
    # disk_usage("/") fails on Windows — use the root of the current drive instead
    try:
        disk_path = (
            os.path.splitdrive(os.getcwd())[0] + "\\" if os.name == "nt" else "/"
        )
        disk = psutil.disk_usage(disk_path).percent
    except Exception:
        disk = 0.0
    # Network: bytes sent+recv since boot → express as % of a 1 Gbps baseline
    net = psutil.net_io_counters()
    net_bytes_per_sec = (net.bytes_sent + net.bytes_recv) / max(1, psutil.boot_time())
    net_pct = min(100.0, round(net_bytes_per_sec / (1_000_000_000 / 8) * 100, 1))
    return {
        "cpu": round(cpu, 1),
        "memory": round(mem, 1),
        "disk": round(disk, 1),
        "network": net_pct,
    }


@app.get("/system/metrics")
async def system_metrics(_auth_claims: dict = Depends(get_current_user_claims)) -> dict:
    """Full metrics history + alert state."""
    return get_metrics_snapshot()


@app.get("/system/dlq")
async def dead_letter_queue(limit: int = 50, _auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Dead letter queue — failed messages for debugging."""
    return {"size": dlq.size(), "entries": dlq.snapshot(limit=limit)}


@app.delete("/system/dlq")
async def clear_dlq(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Clear the dead letter queue."""
    dlq.clear()
    return {"status": "cleared"}


@app.get("/system/circuit-breakers")
async def circuit_breakers(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Circuit breaker states for all downstream services."""
    return {
        "redis": cb_redis.to_dict(),
        "database": cb_database.to_dict(),
        "fusion": cb_fusion.to_dict(),
    }


@app.get("/system/db-writer")
async def db_writer_status(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Batch DB writer stats — buffer depths, flush counts."""
    return get_writer_stats()


@app.post("/debug/force-flush")
async def force_flush(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Return DB writer buffer stats (next flush within 500ms)."""
    return {"status": "ok", "writer_stats": get_writer_stats()}


@app.get("/system/sim-client")
async def sim_client_status() -> dict:
    """Radar TCP listener status."""
    from app.radar.radar_tcp_manager import radar_tcp_manager
    return radar_tcp_manager.get_health()


@app.get("/system/multi-sim")
async def multi_sim_status() -> dict:
    """Radar TCP listener status."""
    from app.radar.radar_tcp_manager import radar_tcp_manager
    return radar_tcp_manager.get_health()


@app.post("/system/multi-sim/start")
async def multi_sim_start(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Start ingestion clients only (connect to existing simulators on 9100–9103)."""
    from app.services.radar.radar_ingestion_service import radar_ingestion

    return await radar_ingestion.start()


@app.post("/system/multi-sim/stop")
async def multi_sim_stop(_auth_claims: dict = Depends(require_admin_role)) -> dict:
    """Stop ingestion clients (external simulators keep running)."""
    from app.services.radar.radar_ingestion_service import radar_ingestion

    return radar_ingestion.stop()


@app.post("/system/sim-client/config")
async def sim_client_config(host: str, port: int, _auth_claims: dict = Depends(require_admin_role)) -> dict:
    """
    Hot-update simulator host/port (takes effect on next reconnect).
    Example: POST /system/sim-client/config?host=192.168.1.10&port=9100
    """
    update_client_config(host, port)
    return {"status": "updated", "host": host, "port": port}


# ── Debug / verification endpoints ────────────────────────────────────────────


@app.get("/debug/db-status")
async def debug_db_status() -> dict:
    """
    Verify database connectivity and radar_tracks table health.
    Run this first when diagnosing pgAdmin visibility issues.
    """

    from sqlalchemy import text

    try:
        async with AsyncSessionLocal() as session:
            # Current database name
            db_row = await session.execute(
                text("SELECT current_database(), current_schema()")
            )
            db_name, schema = db_row.fetchone()

            # Table existence check
            tbl = await session.execute(text("""
                SELECT table_schema, table_name
                FROM information_schema.tables
                WHERE table_name IN ('radar_tracks', 'radar_track_history', 'radar_events')
                ORDER BY table_name
            """))
            tables = [{"schema": r[0], "table": r[1]} for r in tbl.fetchall()]

            # Total row count
            count_row = await session.execute(text("SELECT COUNT(*) FROM radar_tracks"))
            total = count_row.scalar()

            # Last insert timestamp
            last_row = await session.execute(
                text(
                    "SELECT last_updated FROM radar_tracks ORDER BY last_updated DESC LIMIT 1"
                )
            )
            last_r = last_row.fetchone()
            last_insert = str(last_r[0]) if last_r else None

            # Per-radar counts
            per_radar = await session.execute(text("""
                SELECT
                    COALESCE(
                        (SELECT string_agg(track_id, ',') FROM radar_tracks LIMIT 1),
                        'no data'
                    ) AS sample_ids,
                    COUNT(*) AS total
                FROM radar_tracks
            """))

            # History partition check
            parts = await session.execute(text("""
                SELECT tablename FROM pg_tables
                WHERE tablename LIKE 'radar_track_history_%'
                ORDER BY tablename
            """))
            partitions = [r[0] for r in parts.fetchall()]

            return {
                "status": "ok",
                "database": db_name,
                "schema": schema,
                "tables_found": tables,
                "total_tracks": total,
                "last_insert": last_insert,
                "partitions": partitions,
                "writer_stats": get_writer_stats(),
            }
    except Exception as exc:
        return {
            "status": "error",
            "error": str(exc),
            "hint": "Check DATABASE_URL in .env",
        }


@app.get("/debug/radar-count")
async def debug_radar_count() -> dict:
    """
    Per-radar track counts and last-seen timestamps.
    Use this to verify all 4 radars are inserting data.
    """
    from app.database import AsyncSessionLocal
    from sqlalchemy import text

    try:
        async with AsyncSessionLocal() as session:
            # radar_tracks uses track_id prefix to identify radar
            rows = await session.execute(text("""
                SELECT
                    COALESCE(radar_id,
                        CASE
                            WHEN track_id LIKE 'RADAR_1%' THEN 'RADAR_1'
                            WHEN track_id LIKE 'RADAR_2%' THEN 'RADAR_2'
                            WHEN track_id LIKE 'RADAR_3%' THEN 'RADAR_3'
                            WHEN track_id LIKE 'RADAR_4%' THEN 'RADAR_4'
                            ELSE 'OTHER'
                        END
                    ) AS radar_id,
                    COUNT(*)           AS track_count,
                    MAX(last_updated)  AS last_seen
                FROM radar_tracks
                GROUP BY 1
                ORDER BY 1
            """))
            per_radar = {
                r[0]: {"count": r[1], "last_seen": str(r[2])} for r in rows.fetchall()
            }

            # History rows in last 60 seconds
            hist = await session.execute(text("""
                SELECT COUNT(*) FROM radar_track_history
                WHERE recorded_at > NOW() - INTERVAL '60 seconds'
            """))
            recent_history = hist.scalar()

            return {
                "per_radar": per_radar,
                "recent_history": recent_history,
                "writer_stats": get_writer_stats(),
            }
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


@app.get("/debug/radar-status")
async def debug_radar_status() -> dict:
    """TCP multi-simulator client + DB writer health."""
    from app.services.radar.radar_ingestion_service import radar_ingestion

    return radar_ingestion.status()


@app.get("/debug/radar-connections")
async def debug_radar_connections() -> dict:
    """Per-radar TCP listener connection state."""
    from app.radar.radar_tcp_manager import radar_tcp_manager

    return radar_tcp_manager.get_health()


@app.get("/debug/radar-db")
async def debug_radar_db() -> dict:
    """Database + per-radar counts."""
    return await debug_db_status()


@app.get("/debug/ws-status")
async def debug_ws_status() -> dict:
    """Mode + ingestion + WS data path summary."""
    from app.core.mode_manager import get_mode_status
    from app.services.radar.radar_repository import radar_repository

    buckets = await radar_repository.fetch_multi_radar_buckets()
    total = sum(len(v) for v in buckets.values())
    return {
        "mode": get_mode_status(),
        "ws_endpoint": "/anti-drone/ws/multi-radar",
        "db_backed": True,
        "tracks_in_db_broadcast": total,
        "per_radar": {k: len(v) for k, v in buckets.items()},
    }


@app.get("/debug/ingestion-status")
async def debug_ingestion_status() -> dict:
    """Full ingestion pipeline status."""
    from app.services.radar.radar_ingestion_service import radar_ingestion

    return radar_ingestion.status()


@app.get("/debug/radar-counts")
async def debug_radar_counts() -> dict:
    """Alias: per-radar row counts in radar_tracks."""
    return await debug_radar_count()


@app.get("/debug/recent-tracks")
async def debug_recent_tracks(limit: int = 50) -> dict:
    """Latest tracks from PostgreSQL."""
    from app.services.radar.radar_repository import radar_repository

    try:
        tracks = await radar_repository.fetch_recent_tracks(limit=limit)
        counts = await radar_repository.count_by_radar()
        return {
            "tracks": tracks,
            "counts_by_radar": counts,
            "writer_stats": get_writer_stats(),
        }
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


@app.get("/debug/recent")
async def debug_recent(limit: int = 20) -> dict:
    """
    Return the most recently updated radar tracks.
    Use this to confirm live data is flowing into the DB.
    """
    from app.database import AsyncSessionLocal
    from sqlalchemy import text

    try:
        async with AsyncSessionLocal() as session:
            rows = await session.execute(text(f"""
                SELECT
                    track_id, lat, lon, altitude, speed_kmh, heading,
                    drone_type, status, threat_level, distance_m,
                    last_updated, update_count
                FROM radar_tracks
                ORDER BY last_updated DESC
                LIMIT {min(limit, 100)}
            """))
            cols = [
                "track_id",
                "lat",
                "lon",
                "altitude",
                "speed_kmh",
                "heading",
                "drone_type",
                "status",
                "threat_level",
                "distance_m",
                "last_updated",
                "update_count",
            ]
            tracks = [dict(zip(cols, r)) for r in rows.fetchall()]
            for t in tracks:
                if t.get("last_updated"):
                    t["last_updated"] = str(t["last_updated"])
            return {"count": len(tracks), "tracks": tracks}
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


@app.get("/debug/live")
async def debug_live(seconds: int = 10) -> dict:
    """
    Return tracks updated in the last N seconds.
    Use this to verify real-time ingestion is working.
    """
    from app.database import AsyncSessionLocal
    from sqlalchemy import text

    try:
        async with AsyncSessionLocal() as session:
            rows = await session.execute(text(f"""
                SELECT track_id, lat, lon, speed_kmh, threat_level, last_updated
                FROM radar_tracks
                WHERE last_updated > NOW() - INTERVAL '{int(seconds)} seconds'
                ORDER BY last_updated DESC
            """))
            cols = [
                "track_id",
                "lat",
                "lon",
                "speed_kmh",
                "threat_level",
                "last_updated",
            ]
            tracks = [dict(zip(cols, r)) for r in rows.fetchall()]
            for t in tracks:
                if t.get("last_updated"):
                    t["last_updated"] = str(t["last_updated"])
            return {
                "window_seconds": seconds,
                "live_count": len(tracks),
                "tracks": tracks,
            }
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


@app.get("/debug/pipeline")
async def debug_pipeline() -> dict:
    """
    ONE-SHOT pipeline health check.
    Shows exactly where data is being lost.

    Check this URL after starting simulator:
    http://localhost:8000/debug/pipeline

    Expected healthy output:
      mode: SIMULATOR
      queue.blocked_total: 0
      queue.enqueued_total: > 0
      processor.processed: > 0
      db_writer.tracks_upserted: > 0
    """
    from app.core.mode_manager import get_mode, get_mode_status
    from app.radar.queue import queue_stats
    from app.radar.processor import get_processor_stats
    from app.radar.radar_tcp_manager import radar_tcp_manager

    mode = get_mode()
    q_stats = queue_stats()
    proc_stats = get_processor_stats()
    sim_status = radar_tcp_manager.get_health()
    writer = get_writer_stats()

    # Diagnose the problem
    diagnosis = []
    if mode != "SIMULATOR":
        diagnosis.append(
            f"❌ MODE IS '{mode}' — must be SIMULATOR. Click SIMULATOR button in UI."
        )
    if q_stats.get("blocked_total", 0) > 0 and q_stats.get("enqueued_total", 0) == 0:
        diagnosis.append(
            f"❌ ALL PACKETS BLOCKED ({q_stats['blocked_total']}) — mode mismatch"
        )
    if sim_status.get("connected_count", 0) == 0:
        diagnosis.append(
            "❌ NO SIMULATORS CONNECTED — run: python backend/tools/multi_radar_simulator.py"
        )
    if proc_stats.get("processed", 0) == 0 and q_stats.get("enqueued_total", 0) > 0:
        diagnosis.append(
            "❌ PROCESSOR NOT CONSUMING — check radar_stream_processor task"
        )
    if writer.get("tracks_upserted", 0) == 0 and proc_stats.get("processed", 0) > 0:
        diagnosis.append("❌ DB WRITER NOT FLUSHING — check DATABASE_URL in .env")
    if not diagnosis:
        diagnosis.append("✅ Pipeline looks healthy")

    return {
        "diagnosis": diagnosis,
        "mode": mode,
        "mode_status": get_mode_status(),
        "simulators": {
            "connected_count": sim_status.get("connected_count"),
            "running": sim_status.get("running"),
            "radars": {
                rid: {
                    "connected": s["connected"],
                    "queued": s["packets_queued"],
                    "dropped": s["packets_dropped"],
                }
                for rid, s in sim_status.get("radars", {}).items()
            },
        },
        "queue": {
            "depth": q_stats.get("depth"),
            "enqueued_total": q_stats.get("enqueued_total"),
            "blocked_total": q_stats.get("blocked_total"),
            "dropped_total": q_stats.get("dropped_total"),
        },
        "processor": {
            "processed": proc_stats.get("processed"),
            "errors": proc_stats.get("errors"),
            "active_tracks": proc_stats.get("tracks"),
        },
        "db_writer": {
            "tracks_upserted": writer.get("tracks_upserted"),
            "history_inserted": writer.get("history_inserted"),
            "flush_errors": writer.get("flush_errors"),
            "buffer_tracks": writer.get("buffer_tracks"),
            "last_flush_at": writer.get("last_flush_at"),
        },
    }


@app.get("/readyz")
async def readyz() -> dict[str, object]:
    checks: dict[str, str] = {}

    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
            from app.licensing.readiness import check_schema
            await check_schema(conn)
            if settings.ENVIRONMENT.lower() != "development":
                from app.licensing.readiness import check_runtime_role
                await check_runtime_role(conn)
        checks["database"] = "ok"
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database readiness checks failed")

    tcp_listener_service = getattr(app.state, "tcp_listener_service", None)
    if tcp_listener_service is not None and tcp_listener_service.enabled:
        running = bool(tcp_listener_service.get_health_snapshot().get("running"))
        checks["tcp_listener"] = "ok" if running else "not_running"
        if not running:
            raise HTTPException(
                status_code=503, detail="TCP listener service not running"
            )

    crfs_ingest_service = getattr(app.state, "crfs_ingest_service", None)
    if crfs_ingest_service is not None and crfs_ingest_service.enabled:
        running = bool(crfs_ingest_service.health_snapshot().get("running"))
        checks["crfs_ingest"] = "ok" if running else "not_running"
        if not running:
            raise HTTPException(
                status_code=503, detail="CRFS ingest service not running"
            )

    return {"status": "ready", "checks": checks}


@app.on_event("startup")
async def startup_services() -> None:

    # Start automatic APU target timeout monitor
    try:
        from app.services.apu.auto_tracking_service import (
            monitor_auto_tracking,
        )

        app.state.apu_monitor_task = asyncio.create_task(
            monitor_auto_tracking(),
            name="apu-auto-tracking-monitor",
        )

        print("[STARTUP] APU automatic tracking monitor started")

    except Exception as exc:
        print(f"[STARTUP] APU monitor failed to start: {exc}")


    # Schema and bootstrap accounts are explicit deployment steps, never runtime DDL.
    from app.licensing.runtime import register, register_worker
    from app.services.electric_fence_poller import electric_fence_poll_loop
    manager.loop = asyncio.get_running_loop()
    signal_stream_hub.loop = asyncio.get_running_loop()

    # 🔥 Database bootstrap with graceful error handling
    # try:
    #     from app.core.db_bootstrap import bootstrap_database
    #     async with engine.begin() as conn:
    #         await bootstrap_database(conn)
    # except Exception as exc:
    #     print(f"[STARTUP] [WARNING] Database bootstrap failed: {exc}")
    #     print(f"[STARTUP] Application will continue without database - some features may be unavailable")

    # ── Step 3: seed Jammer EW defaults ──────────────────────────────────────
    # from app.database import AsyncSessionLocal
    # from app.services.jammer_ew_service import seed_jammer_ew_defaults

    # try:
    #     async with AsyncSessionLocal() as _seed_db:
    #         await seed_jammer_ew_defaults(_seed_db)
    # except Exception as exc:
    #     print(f"[STARTUP] seed_jammer_ew_defaults failed (non-fatal): {exc}")


    try :
        async with AsyncSessionLocal() as session:
            await load_radar_cache(session)
    except Exception as exc:
        print(f"[STARTUP] [WARNING] Failed to load radar cache: {exc}")


    try:
        await initialize_runtime_services(app)
    except Exception as exc:
        print(f"[STARTUP] [WARNING] Runtime service initialization failed: {exc}")

    # 🔥 START TCP servers as daemon threads (non-blocking)
    try:
        threading.Thread(target=start_signal_analyzer_tcp_server, daemon=True).start()
    except Exception as exc:
        print(f"[STARTUP] [WARNING] Signal analyzer TCP server failed to start: {exc}")

    try:
        threading.Thread(target=start_vehicle_tcp_server, daemon=True).start()
    except Exception as exc:
        print(f"[STARTUP] [WARNING] Vehicle TCP server failed to start: {exc}")


    # async with AsyncSessionLocal() as session:
        # service = CameraService(session)

        # result = await perform_camera_sync(service)

        # print("Initial camera sync:", result)

    from app.services.electric_fence_poller import electric_fence_poll_loop


    # 🔥 START background tasks (continue even if some fail)
    _start_background_task(kafka_listener(), "kafka_listener")
    _start_background_task(fusion_broadcast_loop(), "fusion_broadcast_loop")
    _start_background_task(radar_stream_processor(), "radar_stream_processor")
    _start_background_task(channel_manager.heartbeat_loop(), "channel_manager_heartbeat")
    _start_background_task(redis_consumer_loop(), "redis_consumer_loop")
    _start_background_task(health_monitor_loop(), "health_monitor_loop")
    _start_background_task(db_writer_loop(), "db_writer_loop")
    _start_background_task(electric_fence_poll_loop(), "electric_fence_poll_loop")

    try:
        from app.services.radar.radar_repository import radar_repository
        await radar_repository.ensure_schema()
        print("[STARTUP] radar_tracks schema verified (radar_id, source)")
    except Exception as exc:
        print(f"[STARTUP] radar schema ensure failed: {exc}")

    # Dynamic Radar TCP Listener Manager (C2 binds 0.0.0.0:<port> for each active radar asset)
    try:
        from app.radar.radar_tcp_manager import radar_tcp_manager
        _start_background_task(radar_tcp_manager.start(), "radar_tcp_manager")
        print("[STARTUP] Dynamic Radar TCP Listener Manager started")
    except Exception as exc:
        print(f"[STARTUP] Dynamic Radar TCP Listener Manager failed to start: {exc}")

    # Rule Engine — event dispatcher worker + log retention (no-op unless
    # RULE_ENGINE_ENABLED=true)
    try:
        from app.modules.rule_engine.config import settings as rule_engine_settings
        from app.modules.rule_engine.runtime import (
            start_runtime as start_rule_engine_runtime,
        )
        await start_rule_engine_runtime()
        if rule_engine_settings.enabled:
            print("[STARTUP] Rule Engine runtime started")
        else:
            print("[STARTUP] Rule Engine disabled (RULE_ENGINE_ENABLED=false) — set it to true to enable")
    except Exception as exc:
        print(f"[STARTUP] Rule Engine runtime start failed: {exc}")

    # Audit log — async writer worker + daily retention prune
    try:
        from app.audit.writer import start_runtime as start_audit_runtime

        await start_audit_runtime()
        print("[STARTUP] Audit log writer started")
    except Exception as exc:
        print(f"[STARTUP] Audit log writer start failed: {exc}")

    # Milestone alarm poller — Milestone is pull-based; licensed under 'vms'.
    # Stopped by licensing stop_all() in shutdown_services.
    try:
        from app.modules.vms.services.milestone_event_poller import milestone_event_poll_loop
        await register_worker("milestone_event_poller", ("vms",), milestone_event_poll_loop)
        print("[STARTUP] Milestone event poller registered")
    except Exception as exc:
        print(f"[STARTUP] Milestone event poller failed to register: {exc}")

    # Native camera MediaMTX path restore — adds missing native paths only (never
    # patches or removes; i2V/Milestone paths untouched). Licensed under 'vms'.
    try:
        from app.modules.vms.services.native_camera_service import native_path_restore_loop
        await register_worker("native_camera_path_restore", ("vms",), native_path_restore_loop)
        print("[STARTUP] Native camera path restore registered")
    except Exception as exc:
        print(f"[STARTUP] Native camera path restore failed to register: {exc}")


# @app.on_event("startup")
# async def startup_services() -> None:
#     manager.loop = asyncio.get_running_loop()

#     async with engine.begin() as conn:
#         await bootstrap_database(conn)

#     await initialize_runtime_services(app)

#     # 🔥 START DB WORKER (MANDATORY)
#     asyncio.create_task(db_worker())

#     # 🔥 START TCP SERVER
#     threading.Thread(target=start_tcp_server, daemon=True).start()


@app.on_event("shutdown")
async def shutdown_services() -> None:

    # Stop automatic APU target timeout monitor
    apu_monitor_task = getattr(
        app.state,
        "apu_monitor_task",
        None,
    )

    if apu_monitor_task:
        apu_monitor_task.cancel()

        await asyncio.gather(
            apu_monitor_task,
            return_exceptions=True,
        )

        app.state.apu_monitor_task = None

        print("[SHUTDOWN] APU automatic tracking monitor stopped")

    from app.licensing.runtime import stop_all
    await stop_all()
    task = getattr(app.state, "media_watchdog", None)
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
    # VMS MQTT Service Shutdown
    mqtt_service = getattr(app.state, "mqtt_service", None)
    if mqtt_service:
        try:
            await mqtt_service.stop()
            print("[SHUTDOWN] VMS MQTT Service stopped")
        except Exception as exc:
            print(f"[SHUTDOWN] VMS MQTT Service stop failed: {exc}")

    # Flood Light MQTT Service Shutdown
    fl_mqtt_service = getattr(app.state, "fl_mqtt_service", None)
    if fl_mqtt_service:
        try:
            await fl_mqtt_service.stop()
            print("[SHUTDOWN] Flood Light MQTT Service stopped")
        except Exception as exc:
            print(f"[SHUTDOWN] Flood Light MQTT Service stop failed: {exc}")

    await shutdown_runtime_services(app)

    # APU positioner: STOP and engage the brake before the serial link closes
    from app.services.apu import shutdown_apu_manager, shutdown_dual_axis_apu_manager
    # HPM first: stop any emission before the APU it is mounted on goes away
    from app.services.hpm import shutdown_all_hpm
    await asyncio.to_thread(shutdown_all_hpm)
    await asyncio.to_thread(shutdown_apu_manager)
    await asyncio.to_thread(shutdown_dual_axis_apu_manager)
    # APU positioner: STOP and engage the brake before the serial link closes

    try:
        from app.radar.radar_tcp_manager import radar_tcp_manager
        await radar_tcp_manager.stop()
        print("[SHUTDOWN] Radar TCP Listener Manager stopped")
    except Exception as exc:
        print(f"[SHUTDOWN] Radar TCP Manager stop failed: {exc}")
    # from app.services.apu import shutdown_apu_manager
    # await asyncio.to_thread(shutdown_apu_manager)
    await stop_radar_tcp_server()
    stop_processor()
    stop_monitor()
    stop_writer()
    try:
        from app.services.simulator_service import stop_simulator, _state
        if _state.running or _state.task:
            await stop_simulator()
            print("[SHUTDOWN] Radar Simulator stopped")
    except Exception as exc:
        print(f"[SHUTDOWN] Radar Simulator stop failed: {exc}")
    try:
        pids_rt = get_pids_runtime()
        if pids_rt is not None:
            await pids_rt.stop()
    except Exception as exc:                                # noqa: BLE001
        print(f"[SHUTDOWN] PIDS runtime stop failed: {exc}")
    try:
        from app.modules.access_control.runtime import (
            stop_runtime as stop_access_control_runtime,
        )
        await stop_access_control_runtime()
    except Exception as exc:                                # noqa: BLE001
        print(f"[SHUTDOWN] Access Control runtime stop failed: {exc}")
    try:
        from app.modules.rule_engine.runtime import (
            stop_runtime as stop_rule_engine_runtime,
        )
        await stop_rule_engine_runtime()
        print("[SHUTDOWN] Rule Engine runtime stopped")
    except Exception as exc:                                # noqa: BLE001
        print(f"[SHUTDOWN] Rule Engine runtime stop failed: {exc}")
    # Audit last: the rule engine drain above may still emit system entries.
    try:
        from app.audit.writer import stop_runtime as stop_audit_runtime

        await stop_audit_runtime()
        print("[SHUTDOWN] Audit log writer stopped")
    except Exception as exc:                                # noqa: BLE001
        print(f"[SHUTDOWN] Audit log writer stop failed: {exc}")
    try:
        from app.modules.pids.protocol.tracer import clear_trace_log
        clear_trace_log()
    except Exception as exc:
        pass


# ===============================
# WEBSOCKET: ALERTS (existing)
# ===============================
@app.websocket("/ws/alerts")
async def websocket_alerts(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)


# ===============================
# 🔥 NEW WEBSOCKET: RF STREAM
# ===============================
@app.websocket("/ws/rf")
async def websocket_rf(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)


# ===============================
# 🔥 NEW WEBSOCKET: ASSETS
# ===============================
@app.websocket("/ws/assets")
async def websocket_assets(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)


# # ===============================
# # 🔥 NEW WEBSOCKET: ASSETS
# # ===============================
# @app.websocket("/ws/assets")
# async def websocket_assets(websocket: WebSocket):
#     await manager.connect(websocket)
#     try:
#         while True:
#             await websocket.receive_text()
#     except:
#         manager.disconnect(websocket)


# ===============================
# 🚗 WEBSOCKET: VEHICLE LIVE FEED
# ===============================
@app.websocket("/ws/vehicles")
async def websocket_vehicles(websocket: WebSocket):
    from app.database import AsyncSessionLocal
    from app.services.vehicle_service import get_live_vehicles
    from starlette.websockets import WebSocketState
    from starlette.websockets import WebSocketDisconnect

    await vehicle_ws_manager.connect(websocket)
    try:
        while True:
            # Exit immediately if the client is no longer connected
            if websocket.client_state != WebSocketState.CONNECTED:
                break

            try:
                async with AsyncSessionLocal() as db:
                    rows = await get_live_vehicles(db)

                payload = [
                    {
                        "asset_id": str(r["asset_id"]),
                        "name": r["name"],
                        "type": r["type"],
                        "lat": r["lat"],
                        "lon": r["lon"],
                        "speed_kmh": r["speed_kmh"],
                        "heading_deg": r["heading_deg"],
                        "battery_pct": r["battery_pct"],
                        "ignition": r["ignition"],
                        "online": r["online"],
                        "last_seen": (
                            r["last_seen"].isoformat() if r["last_seen"] else None
                        ),
                        "updated_at": (
                            r["updated_at"].isoformat() if r.get("updated_at") else None
                        ),
                    }
                    for r in rows
                    if r["lat"] is not None and r["lon"] is not None
                ]

                # Final state guard before send
                if websocket.client_state == WebSocketState.CONNECTED:
                    await websocket.send_json(payload)

            except WebSocketDisconnect:
                break
            except Exception as exc:
                # DB / serialisation error — log, do not kill the connection
                print(f"⚠️ WS vehicle push error: {exc}")

            await asyncio.sleep(2)

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        vehicle_ws_manager.disconnect(websocket)
