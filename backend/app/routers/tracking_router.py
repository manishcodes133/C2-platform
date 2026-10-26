"""
Tracking Intelligence Router
REST + WebSocket endpoints for real-time asset/vehicle/personnel tracking.

REST:
  POST /tracking/update          — ingest one location update
  POST /tracking/update/batch    — ingest multiple updates
  GET  /tracking/entities        — list all entities (optional ?category=&status=)
  GET  /tracking/{entity_id}     — get single entity
  GET  /tracking/{entity_id}/history — movement history
  GET  /tracking/analytics       — summary stats
  GET  /tracking/heatmap         — activity heatmap
  GET  /tracking/alerts          — unresolved alerts
  POST /tracking/alerts/{id}/resolve — resolve alert
  GET  /tracking/fences          — list geo-fences
  POST /tracking/fences          — create geo-fence
  DELETE /tracking/fences/{id}   — delete geo-fence

WebSocket:
  /ws/tracking  — live position stream (broadcast)
  /ws/tracking/alerts — alert stream (broadcast)
"""
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.websocket_manager import manager
from app.database import get_db
from app.deps import require_permission
from app.models_tracking import GeoFence, TrackingAlert, TrackingEntity, TrackingHistory
from app.schemas_tracking import (
    AlertRead, AnalyticsSummary, EntityRead, GeoFenceCreate, GeoFenceRead,
    HistoryPoint, TrackingUpdate,
)
from app.services.tracking_service import (
    get_analytics, get_entity, get_heatmap, get_history, ingest_update, list_entities,
)

router = APIRouter(prefix="/tracking", tags=["tracking"])


# ── Ingest ────────────────────────────────────────────────────────────────────

@router.post("/update", status_code=202)
async def update_entity(
    payload: TrackingUpdate,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "write")),
):
    result = await ingest_update(payload, db)
    return {"ok": True, "broadcast": result}


@router.post("/update/batch", status_code=202)
async def update_batch(
    payloads: list[TrackingUpdate],
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "write")),
):
    results = []
    for p in payloads:
        results.append(await ingest_update(p, db))
    return {"ok": True, "processed": len(results)}


# ── Query ─────────────────────────────────────────────────────────────────────

@router.get("/entities", response_model=list[EntityRead])
async def list_all_entities(
    category: Optional[str] = Query(None),
    status:   Optional[str] = Query(None),
    limit:    int           = Query(200, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    return await list_entities(db, category=category, status=status, limit=limit)


@router.get("/analytics", response_model=AnalyticsSummary)
async def analytics(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    return await get_analytics(db)


@router.get("/heatmap")
async def heatmap(
    grid_deg: float = Query(0.01, gt=0, le=1.0),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    return await get_heatmap(db, grid_deg=grid_deg)


@router.get("/alerts", response_model=list[AlertRead])
async def list_alerts(
    severity: Optional[str] = Query(None),
    limit:    int           = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    q = select(TrackingAlert).where(TrackingAlert.resolved == False)
    if severity: q = q.where(TrackingAlert.severity == severity)
    q = q.order_by(desc(TrackingAlert.created_at)).limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


@router.post("/alerts/{alert_id}/resolve", status_code=200)
async def resolve_alert(
    alert_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "write")),
):
    result = await db.execute(select(TrackingAlert).where(TrackingAlert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(404, "Alert not found")
    alert.resolved = True
    await db.commit()
    return {"ok": True}


@router.get("/{entity_id}", response_model=EntityRead)
async def get_one(
    entity_id: str,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    entity = await get_entity(entity_id, db)
    if not entity:
        raise HTTPException(404, f"Entity '{entity_id}' not found")
    return entity


@router.get("/{entity_id}/history", response_model=list[HistoryPoint])
async def entity_history(
    entity_id: str,
    limit:     int                  = Query(500, ge=1, le=5000),
    since:     Optional[datetime]   = Query(None),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    return await get_history(entity_id, db, limit=limit, since=since)


# ── Geo-fences ────────────────────────────────────────────────────────────────

@router.get("/fences", response_model=list[GeoFenceRead])
async def list_fences(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "read")),
):
    result = await db.execute(select(GeoFence).where(GeoFence.active == True))
    return list(result.scalars().all())


@router.post("/fences", response_model=GeoFenceRead, status_code=201)
async def create_fence(
    payload: GeoFenceCreate,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "write")),
):
    fence = GeoFence(**payload.model_dump())
    db.add(fence)
    await db.commit()
    await db.refresh(fence)
    return fence


@router.delete("/fences/{fence_id}", status_code=204)
async def delete_fence(
    fence_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("tracking", "write")),
):
    result = await db.execute(select(GeoFence).where(GeoFence.id == fence_id))
    fence = result.scalar_one_or_none()
    if not fence:
        raise HTTPException(404, "Fence not found")
    fence.active = False
    await db.commit()


# ── WebSocket endpoints ───────────────────────────────────────────────────────

@router.websocket("/ws/tracking")
async def ws_tracking(websocket: WebSocket):
    """Live position stream — all tracking updates broadcast here."""
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()   # keep-alive; client can send pings
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


@router.websocket("/ws/tracking/alerts")
async def ws_tracking_alerts(websocket: WebSocket):
    """Alert stream — only tracking_alert events."""
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)

@router.websocket('/live-locations')
async def live_locations_proxy(websocket: WebSocket):
    """Read-only TrackFit stream; AccessGate enforces session, license and tracking read."""
    import asyncio
    import websockets
    from websockets.exceptions import ConnectionClosed
    try:
        async with websockets.connect('ws://trackfit:8001/api/v1/locations/ws/locations', open_timeout=5, max_size=1048576) as upstream:
            await websocket.accept()
            async def forward():
                async for message in upstream:
                    if isinstance(message, str):
                        await websocket.send_text(message)
            async def disconnected():
                while True:
                    await websocket.receive_text()
            tasks = [asyncio.create_task(forward()), asyncio.create_task(disconnected())]
            try:
                done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    task.result()
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except (OSError, TimeoutError, ConnectionClosed, WebSocketDisconnect):
        pass
    finally:
        from starlette.websockets import WebSocketState
        if websocket.client_state != WebSocketState.DISCONNECTED:
            await websocket.close(code=1011)
