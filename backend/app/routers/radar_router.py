"""
Radar Router
REST + WebSocket endpoints for the radar simulation engine.

REST:
  GET  /radar/dataset          — return pre-generated 3000-point dataset
  GET  /radar/dataset/summary  — summary stats of the dataset
  GET  /radar/status           — current live target count

WebSocket:
  /ws/radar  — live radar detections streamed every 100ms
"""
from app.deps import get_current_user_claims
from fastapi import Depends
import asyncio
from typing import Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.websocket_manager import manager
from app.deps import require_permission
from app.services.radar_service import generate_dataset, radar_tick
from app.services.fusion_service import fusion_engine

router = APIRouter(prefix="/radar", tags=["radar"])

# Cache the dataset so it's generated once
_dataset_cache: list[dict] | None = None


def _get_dataset() -> list[dict]:
    global _dataset_cache
    if _dataset_cache is None:
        _dataset_cache = generate_dataset(3000)
    return _dataset_cache


# ── REST ──────────────────────────────────────────────────────────────────────

@router.get("/dataset")
async def get_dataset(
    limit:      int           = Query(3000, ge=1, le=3000),
    drone_type: Optional[str] = Query(None, description="Filter by drone_type"),
    min_conf:   float         = Query(0.0,  ge=0.0, le=1.0),
    status:     Optional[str] = Query(None), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Return the pre-generated 3000-point radar detection dataset."""
    data = _get_dataset()
    if drone_type:
        data = [d for d in data if d["drone_type"] == drone_type]
    if min_conf > 0:
        data = [d for d in data if d["confidence"] >= min_conf]
    if status:
        data = [d for d in data if d["status"] == status]
    return data[:limit]


@router.get("/dataset/summary")
async def dataset_summary(_auth_claims: dict = Depends(get_current_user_claims)):
    """Aggregated statistics over the full 3000-point dataset."""
    data = _get_dataset()

    by_type:   dict[str, int]   = {}
    by_threat: dict[str, int]   = {}
    by_status: dict[str, int]   = {}
    conf_sum   = 0.0
    speed_sum  = 0.0
    rcs_sum    = 0.0

    for d in data:
        by_type[d["drone_type"]]  = by_type.get(d["drone_type"], 0) + 1
        by_threat[d["threat"]]    = by_threat.get(d["threat"], 0) + 1
        by_status[d["status"]]    = by_status.get(d["status"], 0) + 1
        conf_sum  += d["confidence"]
        speed_sum += d["speed"]
        rcs_sum   += d["rcs"]

    n = len(data)
    return {
        "total_detections": n,
        "by_drone_type":    by_type,
        "by_threat_level":  by_threat,
        "by_status":        by_status,
        "avg_confidence":   round(conf_sum / n, 3) if n else 0,
        "avg_speed_ms":     round(speed_sum / n, 2) if n else 0,
        "avg_rcs_m2":       round(rcs_sum / n, 4) if n else 0,
        "false_positive_pct": round(by_type.get("Bird (False+)", 0) / n * 100, 1) if n else 0,
    }


@router.get("/status")
async def radar_status(_auth_claims: dict = Depends(get_current_user_claims)):
    """Current live radar state."""
    from app.services.radar_service import _stream_state
    return {
        "active_targets": len(_stream_state._targets),
        "tick":           _stream_state._tick,
    }


# ── WebSocket ─────────────────────────────────────────────────────────────────

@router.websocket("/ws/radar")
async def ws_radar(websocket: WebSocket):
    """
    Live radar stream.
    🔥 STRICT MODE ISOLATION:
      - DEMO mode: generates fake radar detections
      - LIVE mode: real radar hardware only (no demo generation)
      - SIMULATOR mode: NO radar demo data (simulator feeds via queue)
    """
    from app.core.mode_manager import get_mode
    await manager.connect(websocket)
    try:
        while True:
            current_mode = get_mode()

            # 🔥 SIMULATOR mode: radar demo BLOCKED — data comes from simulator pipeline
            if current_mode == "SIMULATOR":
                await asyncio.sleep(1.0)
                continue

            # 🔥 LIVE mode: real hardware only — no demo generation
            if current_mode == "LIVE":
                await asyncio.sleep(0.5)
                continue

            # 🔥 DEMO mode only: generate fake radar detections
            detections = await radar_tick()
            import asyncio as _asyncio
            for det in detections:
                _asyncio.create_task(fusion_engine.ingest_radar(det))
            await asyncio.sleep(0.1)
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
