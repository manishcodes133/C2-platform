"""
Anti-Drone Router — WebSocket hub + REST endpoints
WebSocket channels:
  /ws/fusion   — fused multi-sensor state (500ms)
  /ws/radar    — radar detections (100ms) [existing, re-exported here]
  /ws/rf       — RF signal stream
  /ws/cctv     — CCTV AI bounding boxes

REST:
  POST /anti-drone/jammer/activate
  POST /anti-drone/jammer/deactivate
  POST /anti-drone/track/{track_id}/lock
  GET  /anti-drone/tracks
  GET  /anti-drone/threat
  GET  /anti-drone/health
"""

from app.deps import get_current_user_claims
from fastapi import Depends
import asyncio
import json
import math
import random
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from starlette.websockets import WebSocketState

from app.core.websocket_manager import manager
from app.services.fusion_service import fusion_engine
from app.radar.state_manager import track_state_manager
from app.radar.event_engine import event_queue_stats

router = APIRouter(prefix="/anti-drone", tags=["anti-drone"])

BASE_LAT = 12.9716
BASE_LON = 77.5946


# ── REST ──────────────────────────────────────────────────────────────────────


class JammerRequest(BaseModel):
    frequency: str  # "2.4GHz" | "5.8GHz" | "900MHz" | "ALL BANDS"


@router.post("/jammer/activate")
async def jammer_activate(req: JammerRequest, _auth_claims: dict = Depends(get_current_user_claims)) -> dict[str, Any]:
    await fusion_engine.activate_jammer(req.frequency)
    return {"status": "activated", "frequency": req.frequency}


@router.post("/jammer/deactivate")
async def jammer_deactivate(req: JammerRequest, _auth_claims: dict = Depends(get_current_user_claims)) -> dict[str, Any]:
    await fusion_engine.deactivate_jammer(req.frequency)
    return {"status": "deactivated", "frequency": req.frequency}


@router.post("/track/{track_id}/lock")
async def lock_track(track_id: str, _auth_claims: dict = Depends(get_current_user_claims)) -> dict[str, Any]:
    await fusion_engine.lock_track(track_id)
    return {"status": "locked", "track_id": track_id}


@router.get("/tracks")
async def get_tracks(_auth_claims: dict = Depends(get_current_user_claims)) -> list[dict[str, Any]]:
    return fusion_engine.snapshot()


@router.get("/threat")
async def get_threat(_auth_claims: dict = Depends(get_current_user_claims)) -> dict[str, Any]:
    return fusion_engine.get_threat_summary()


@router.get("/health")
async def get_health() -> dict[str, Any]:
    tracks = fusion_engine.snapshot()
    return {
        "status": "operational",
        "active_tracks": len(tracks),
        "threat": fusion_engine.get_threat_summary(),
        "radar_tracks": track_state_manager.active_count(),
        "event_queue": event_queue_stats(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/overview")
async def get_overview() -> dict[str, Any]:
    """
    Authoritative snapshot of all radars, targets, alerts, and system status.
    Ensures the frontend Operator Radar page initializes immediately without waiting for WebSockets.
    """
    from app.radar.radar_tcp_manager import radar_tcp_manager
    print("[RADAR_API] overview request")
    snapshot = await radar_tcp_manager.get_overview_snapshot()
    print(f"[RADAR_API] overview response radars={len(snapshot.get('radars', []))} targets_buckets={len(snapshot.get('targets', {}))}")
    return snapshot


@router.get("/alerts")
async def get_alerts(limit: int = 50) -> list[dict[str, Any]]:
    """Fetch recent radar alerts/events."""
    from app.services.radar.radar_repository import radar_repository
    return await radar_repository.fetch_recent_events(limit=limit)


@router.get("/radar-health")
async def get_radar_health() -> dict[str, Any]:
    """
    Production Radar TCP connection health panel.
    Returns status of dynamic listeners created from PostgreSQL assets.
    """
    from app.core.mode_manager import get_mode
    from app.radar.radar_tcp_manager import radar_tcp_manager
    from app.services.radar.db_writer import get_writer_stats

    mgr_health = radar_tcp_manager.get_health()
    writer_stats = get_writer_stats()
    mode = get_mode()

    return {
        **mgr_health,
        "mode": mode,
        "tcp_listener_running": True,
        "db_writer": {
            "tracks_upserted": writer_stats.get("tracks_upserted", 0),
            "flush_errors": writer_stats.get("flush_errors", 0),
            "last_flush_at": writer_stats.get("last_flush_at"),
        },
    }




# ── WebSocket: Fusion stream ──────────────────────────────────────────────────


@router.websocket("/ws/fusion")
async def ws_fusion(websocket: WebSocket) -> None:
    """
    Streams fused multi-sensor state every 500ms.
    🔥 STRICT MODE ISOLATION:
      - SIMULATOR mode: only broadcasts when simulator is connected
      - LIVE mode: only broadcasts when hardware is connected
      - DEMO mode: broadcasts fusion state (fed by demo generators)
    """
    from app.core.mode_manager import get_mode

    await manager.connect(websocket)
    try:
        while True:
            current_mode = get_mode()

            # 🔥 SIMULATOR mode: only send data if at least one radar is connected
            if current_mode == "SIMULATOR":
                from app.radar.multi_simulator_client import get_multi_client_status

                multi_status = get_multi_client_status()
                if multi_status.get("connected_count", 0) == 0:
                    # No radars connected — send empty state so UI clears
                    await websocket.send_json(
                        {
                            "type": "fusion_state",
                            "tracks": [],
                            "threat": {"level": "LOW", "score": 0, "active_tracks": 0},
                            "ts": datetime.now(timezone.utc).isoformat(),
                            "source": "simulator",
                            "mode": "SIMULATOR",
                        }
                    )
                    await asyncio.sleep(0.5)
                    continue

            # 🔥 LIVE mode: only send data if TCP server has active connections
            if current_mode == "LIVE":
                from app.radar.tcp_server import get_server_health

                health = get_server_health()
                if not health.get("active_connections", 0):
                    await websocket.send_json(
                        {
                            "type": "fusion_state",
                            "tracks": [],
                            "threat": {"level": "LOW", "score": 0, "active_tracks": 0},
                            "ts": datetime.now(timezone.utc).isoformat(),
                            "source": "live",
                            "mode": "LIVE",
                        }
                    )
                    await asyncio.sleep(0.5)
                    continue

            tracks = fusion_engine.snapshot()
            threat = fusion_engine.get_threat_summary()
            await websocket.send_json(
                {
                    "type": "fusion_state",
                    "tracks": tracks,
                    "threat": threat,
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "source": current_mode.lower(),
                    "mode": current_mode,
                }
            )
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


# ── WebSocket: RF stream ──────────────────────────────────────────────────────


def _rand(a: float, b: float) -> float:
    return a + random.random() * (b - a)


_RF_PROFILES = [
    {"freq": "2.4GHz", "mhz": 2440, "bw": 22, "type": "DRONE", "weight": 30},
    {"freq": "5.8GHz", "mhz": 5800, "bw": 38, "type": "DRONE", "weight": 25},
    {"freq": "900MHz", "mhz": 915, "bw": 12, "type": "DRONE", "weight": 15},
    {"freq": "2.4GHz", "mhz": 2440, "bw": 22, "type": "WIFI", "weight": 20},
    {"freq": "2.4GHz", "mhz": 2440, "bw": 3, "type": "BLUETOOTH", "weight": 10},
]

_rf_signals: list[dict[str, Any]] = []
_rf_tick = 0


def _rf_demo_tick() -> list[dict[str, Any]]:
    global _rf_tick, _rf_signals
    _rf_tick += 1

    # Spawn new signals
    if _rf_tick % 8 == 0 and len(_rf_signals) < 12:
        profiles = _RF_PROFILES
        weights = [p["weight"] for p in profiles]
        p = random.choices(profiles, weights=weights)[0]
        angle = _rand(0, 2 * math.pi)
        dist = _rand(0.5, 8)
        sig = {
            "id": f"RF_{_rf_tick:04d}",
            "frequency": p["freq"],
            "freq_mhz": p["mhz"],
            "bandwidth_mhz": p["bw"],
            "power_dbm": _rand(-95, -45),
            "snr_db": _rand(5, 35),
            "doa": _rand(0, 360),
            "doa_delta": 0.0,
            "confidence": _rand(0.5, 0.95),
            "signal_type": p["type"],
            "hop_count": random.randint(0, 5),
            "burst": random.random() > 0.6,
            "lat": BASE_LAT + dist * 0.009 * math.sin(angle),
            "lon": BASE_LON + dist * 0.009 * math.cos(angle),
            "source": "rf",
            "sources": ["rf"],
            "_age": 0,
        }
        _rf_signals.append(sig)

    # Update existing
    updated = []
    for s in _rf_signals:
        s["_age"] += 1
        s["power_dbm"] = max(-115, min(-30, s["power_dbm"] + _rand(-2, 2)))
        s["doa_delta"] = _rand(0, 8)
        s["doa"] = (s["doa"] + s["doa_delta"]) % 360
        s["confidence"] = max(0.1, min(0.99, s["confidence"] + _rand(-0.02, 0.03)))
        if s["_age"] < 60:
            updated.append(s)
    _rf_signals = updated

    return [{k: v for k, v in s.items() if not k.startswith("_")} for s in _rf_signals]


@router.websocket("/ws/rf")
async def ws_rf(websocket: WebSocket) -> None:
    """
    RF signal stream.
    🔥 STRICT MODE ISOLATION:
      - DEMO mode: generates fake RF signals
      - LIVE mode: real DF/Kafka data pushed via manager.broadcast() — no polling loop
      - SIMULATOR mode: NO RF data (simulator has its own pipeline)
    """
    from app.core.mode_manager import get_mode

    await manager.connect(websocket)
    try:
        current_mode = get_mode()

        # 🔥 SIMULATOR mode: RF pipeline is COMPLETELY BLOCKED
        if current_mode == "SIMULATOR":
            while True:
                await websocket.send_json(
                    {
                        "type": "rf_update",
                        "signals": [],
                        "ts": datetime.now(timezone.utc).isoformat(),
                        "source": "simulator",
                        "mode": "SIMULATOR",
                    }
                )
                await asyncio.sleep(1.0)

        # 🔥 LIVE mode: real DF data arrives via manager.broadcast() from Kafka consumer.
        # Do NOT send empty signals in a loop — that blocks the client from processing
        # the real df_reading messages injected by manager.broadcast().
        # Simply keep the connection alive by waiting for client messages.
        if current_mode == "LIVE":
            while True:
                try:
                    await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
                except asyncio.TimeoutError:
                    # Send a keepalive ping so the client knows we're still here
                    await websocket.send_json({"type": "ping", "ts": datetime.now(timezone.utc).isoformat()})

        # 🔥 DEMO mode only: generate fake RF signals
        while True:
            signals = _rf_demo_tick()
            for sig in signals:
                if sig.get("signal_type") == "DRONE":
                    asyncio.create_task(fusion_engine.ingest_rf(sig))
            await websocket.send_json(
                {
                    "type": "rf_update",
                    "signals": signals,
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "source": "demo",
                    "mode": "DEMO",
                }
            )
            await asyncio.sleep(0.3)
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


# ── WebSocket: CCTV AI stream ─────────────────────────────────────────────────

_cctv_tick = 0
_cctv_targets: list[dict[str, Any]] = []


def _cctv_demo_tick() -> list[dict[str, Any]]:
    global _cctv_tick, _cctv_targets
    _cctv_tick += 1

    if _cctv_tick % 15 == 0 and len(_cctv_targets) < 4:
        _cctv_targets.append(
            {
                "id": f"CAM_{_cctv_tick:04d}",
                "track_id": None,
                "label": random.choice(["DRONE", "BIRD", "DRONE", "DRONE"]),
                "confidence": _rand(0.65, 0.98),
                "bbox": [
                    _rand(0.1, 0.7),
                    _rand(0.1, 0.7),
                    _rand(0.05, 0.2),
                    _rand(0.05, 0.2),
                ],
                "camera_id": random.choice(["CAM_N", "CAM_S", "CAM_E", "CAM_W"]),
                "_age": 0,
            }
        )

    updated = []
    for t in _cctv_targets:
        t["_age"] += 1
        t["confidence"] = max(0.3, min(0.99, t["confidence"] + _rand(-0.02, 0.02)))
        # Drift bbox
        t["bbox"][0] = max(0, min(0.9, t["bbox"][0] + _rand(-0.01, 0.01)))
        t["bbox"][1] = max(0, min(0.9, t["bbox"][1] + _rand(-0.01, 0.01)))
        if t["_age"] < 80:
            updated.append(t)
    _cctv_targets = updated

    return [
        {k: v for k, v in t.items() if not k.startswith("_")} for t in _cctv_targets
    ]


@router.websocket("/ws/cctv")
async def ws_cctv(websocket: WebSocket) -> None:
    """
    CCTV AI detection stream.
    🔥 STRICT MODE ISOLATION:
      - DEMO mode: generates fake detections
      - LIVE mode: real CCTV data only (no demo generation)
      - SIMULATOR mode: NO CCTV data
    """
    from app.core.mode_manager import get_mode

    await manager.connect(websocket)
    try:
        while True:
            current_mode = get_mode()

            # 🔥 SIMULATOR mode: CCTV pipeline BLOCKED
            if current_mode == "SIMULATOR":
                await websocket.send_json(
                    {
                        "type": "cctv_update",
                        "detections": [],
                        "ts": datetime.now(timezone.utc).isoformat(),
                        "source": "simulator",
                        "mode": "SIMULATOR",
                    }
                )
                await asyncio.sleep(1.0)
                continue

            # 🔥 LIVE mode: real CCTV data only — no demo generation
            if current_mode == "LIVE":
                await websocket.send_json(
                    {
                        "type": "cctv_update",
                        "detections": [],
                        "ts": datetime.now(timezone.utc).isoformat(),
                        "source": "live",
                        "mode": "LIVE",
                    }
                )
                await asyncio.sleep(0.5)
                continue

            # 🔥 DEMO mode only: generate fake detections
            detections = _cctv_demo_tick()
            for det in detections:
                if det.get("label") == "DRONE":
                    asyncio.create_task(fusion_engine.ingest_cctv(det))
            await websocket.send_json(
                {
                    "type": "cctv_update",
                    "detections": detections,
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "source": "demo",
                    "mode": "DEMO",
                }
            )
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


# ── WebSocket: Multi-radar aggregated stream ──────────────────────────────────


def update_multi_radar_state(radar_id: str, targets: list[dict]) -> None:
    """Deprecated — multi-radar state is read from PostgreSQL only."""
    pass


@router.websocket("/ws/multi-radar")
async def ws_multi_radar(websocket: WebSocket) -> None:
    """
    DB-backed multi-radar stream — reads radar_tracks from PostgreSQL every 500ms
    and also receives real-time broadcast events (radar_target_update, radar_alert, etc.)
    via manager.connect().
    """
    from app.services.radar.radar_repository import radar_repository
    from app.services.radar.multi_radar_fusion import log_fusion_metrics

    await manager.connect(websocket)
    send_lock = asyncio.Lock()

    async def client_reader():
        try:
            while websocket.client_state == WebSocketState.CONNECTED:
                text = await websocket.receive_text()
                try:
                    data = json.loads(text)
                    if data.get("type") == "ping":
                        async with send_lock:
                            if websocket.client_state == WebSocketState.CONNECTED:
                                await websocket.send_json({"type": "pong", "ts": datetime.now(timezone.utc).isoformat()})
                except Exception:
                    pass
        except Exception:
            pass

    reader_task = asyncio.create_task(client_reader())

    try:
        while websocket.client_state == WebSocketState.CONNECTED:
            buckets = await radar_repository.fetch_multi_radar_buckets()
            recent_events = await radar_repository.fetch_recent_events(limit=25)
            total = sum(len(v) for v in buckets.values())
            try:
                await log_fusion_metrics()
            except Exception:
                pass

            if websocket.client_state != WebSocketState.CONNECTED:
                break

            try:
                async with send_lock:
                    if websocket.client_state == WebSocketState.CONNECTED:
                        await websocket.send_json(
                            {
                                "type": "multi_radar_update",
                                "db_backed": True,
                                "ts": datetime.now(timezone.utc).isoformat(),
                                "data": buckets,
                                "events": recent_events,
                                "total_targets": total,
                            }
                        )
            except (WebSocketDisconnect, RuntimeError):
                break
            except Exception as exc:
                print(f"[RADAR WS] Send error: {exc}")
                break

            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[RADAR WS] Client session ended: {exc}")
    finally:
        reader_task.cancel()
        manager.disconnect(websocket)
        try:
            if websocket.client_state == WebSocketState.CONNECTED:
                await websocket.close()
        except Exception:
            pass



# ── WebSocket: DB-first multi-radar stream ────────────────────────────────────


@router.websocket("/ws/radar-db")
async def ws_radar_db(websocket: WebSocket) -> None:
    """
    DB-first multi-radar WebSocket.
    Reads latest tracks from PostgreSQL every 1 second via radar_repository
    (reuses the shared session pool — no per-loop session creation).
    Groups by radar_id and broadcasts:
    {
      "type": "db_radar_update",
      "RADAR_1": [...], "RADAR_2": [...], "RADAR_3": [...], "RADAR_4": [...],
      "total": N,
      "ts": "ISO8601"
    }
    Frontend connects here to get DB-backed data.
    """
    from app.services.radar.radar_repository import radar_repository

    await manager.connect(websocket)
    try:
        while websocket.client_state == WebSocketState.CONNECTED:
            try:
                # Reuse the shared repository method — single pooled session,
                # no per-loop AsyncSessionLocal() that leaks file descriptors.
                buckets = await radar_repository.fetch_multi_radar_buckets()
                total = sum(len(v) for v in buckets.values())

                await websocket.send_json(
                    {
                        "type": "db_radar_update",
                        "RADAR_1": buckets.get("RADAR_1", []),
                        "RADAR_2": buckets.get("RADAR_2", []),
                        "RADAR_3": buckets.get("RADAR_3", []),
                        "RADAR_4": buckets.get("RADAR_4", []),
                        "total": total,
                        "ts": datetime.now(timezone.utc).isoformat(),
                    }
                )
            except Exception as exc:
                try:
                    await websocket.send_json(
                        {
                            "type": "db_radar_update",
                            "error": str(exc),
                            "total": 0,
                            "ts": datetime.now(timezone.utc).isoformat(),
                        }
                    )
                except Exception:
                    manager.disconnect(websocket)
                    break

            await asyncio.sleep(1.0)

    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
