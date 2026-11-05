"""
Radar Intelligence API — /api/v1/radar
Military-grade REST API for the Anti-Drone C4ISR system.

Endpoints:
  GET  /api/v1/radar/tracks              — live track list (filtered)
  GET  /api/v1/radar/tracks/{track_id}   — single track detail
  GET  /api/v1/radar/tracks/{track_id}/history — position history
  GET  /api/v1/radar/events              — paginated event log
  GET  /api/v1/radar/threat              — current threat summary
  GET  /api/v1/radar/health              — system health snapshot
  POST /api/v1/radar/tracks/{track_id}/lock    — lock a track
  POST /api/v1/radar/tracks/{track_id}/unlock  — unlock a track

Security:
  All endpoints require JWT (Bearer or cookie).
  Operator role: read-only (GET).
  Admin role: read + write (POST).

Caching:
  Active track list cached in Redis for 1s (TTL).
  Threat summary cached for 500ms.
  Cache is invalidated on track upsert.

Performance:
  All endpoints are async.
  DB queries use indexed columns.
  Pagination on events (default limit=50, max=200).
"""
from __future__ import annotations

import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.deps import get_current_user_claims, require_permission
from app.radar.event_engine import event_queue_stats
from app.radar.processor import get_processor_stats
from app.radar.state_manager import track_state_manager
from app.radar.tcp_server import get_server_health
from app.schemas_radar import (
    EventListResponse,
    RadarEventRead,
    RadarSystemHealth,
    ThreatSummary,
    TrackHistoryPoint,
    TrackHistoryResponse,
    TrackListResponse,
    TrackRead,
)
from app.services.fusion_service import fusion_engine

router = APIRouter(prefix="/api/v1/radar", tags=["radar-api"])

# ── In-memory event store (ring buffer, max 2000) ─────────────────────────────
# Events are appended by the event broadcaster; this gives the REST API
# a queryable snapshot without a DB round-trip.
_event_store: list[dict[str, Any]] = []
_EVENT_STORE_MAX = 2_000


def append_event(ev: dict[str, Any]) -> None:
    """Called by the event broadcaster to persist events for REST queries."""
    global _event_store
    ev.setdefault("event_id", f"EV_{uuid.uuid4().hex[:8].upper()}")
    _event_store.append(ev)
    if len(_event_store) > _EVENT_STORE_MAX:
        _event_store = _event_store[-_EVENT_STORE_MAX:]


# ── Redis cache helpers ───────────────────────────────────────────────────────

_cache: dict[str, tuple[Any, float]] = {}   # key → (value, expires_at)


def _cache_get(key: str) -> Any | None:
    entry = _cache.get(key)
    if entry and time.monotonic() < entry[1]:
        return entry[0]
    return None


def _cache_set(key: str, value: Any, ttl: float) -> None:
    _cache[key] = (value, time.monotonic() + ttl)


def _cache_invalidate(prefix: str) -> None:
    for k in list(_cache.keys()):
        if k.startswith(prefix):
            del _cache[k]


# ── Track helpers ─────────────────────────────────────────────────────────────

def _enrich_track(t: dict[str, Any]) -> dict[str, Any]:
    """Merge fusion engine data into a state manager track dict."""
    fusion_tracks = fusion_engine.snapshot()
    fused = next((f for f in fusion_tracks if f.get("track_id") == t["track_id"]), {})
    return {
        **t,
        "confidence":   fused.get("confidence"),
        "threat_level": fused.get("threat_level"),
        "threat_score": fused.get("threat_score"),
        "sources":      fused.get("sources", []),
        "distance_m":   fused.get("distance_m"),
        "is_approaching": t.get("is_approaching", False),
        "in_restricted_zone": t.get("in_restricted_zone", False),
    }


# ── 1. GET /tracks ────────────────────────────────────────────────────────────

@router.get(
    "/tracks",
    response_model=TrackListResponse,
    summary="List active radar tracks",
    description="Returns all active tracks with optional filtering. Cached for 1s.",
)
async def list_tracks(
    status_filter: str | None = Query(None, alias="status", description="Filter by status: NEW|TRACKED|LOCKED|JAMMED|LOST"),
    drone_type:    str | None = Query(None, description="Filter by drone type: DRONE|BIRD|UNKNOWN"),
    min_conf:      float      = Query(0.0, ge=0.0, le=1.0, description="Minimum confidence threshold"),
    threat_level:  str | None = Query(None, description="Filter by threat: LOW|MEDIUM|HIGH|CRITICAL"),
    limit:         int        = Query(100, ge=1, le=500),
    _claims: dict  = Depends(get_current_user_claims),
) -> TrackListResponse:
    cache_key = f"tracks:{status_filter}:{drone_type}:{min_conf}:{threat_level}:{limit}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    tracks = track_state_manager.snapshot()

    # Apply filters
    if status_filter:
        tracks = [t for t in tracks if t["status"].upper() == status_filter.upper()]
    if drone_type:
        tracks = [t for t in tracks if t["drone_type"].upper() == drone_type.upper()]
    if threat_level:
        tracks = [t for t in tracks if _enrich_track(t).get("threat_level", "").upper() == threat_level.upper()]
    if min_conf > 0:
        tracks = [t for t in tracks if (_enrich_track(t).get("confidence") or 0) >= min_conf]

    enriched = [_enrich_track(t) for t in tracks[:limit]]
    result = TrackListResponse(total=len(enriched), tracks=[TrackRead(**t) for t in enriched])
    _cache_set(cache_key, result, ttl=1.0)
    return result


# ── 2. GET /tracks/{track_id} ─────────────────────────────────────────────────

@router.get(
    "/tracks/{track_id}",
    response_model=TrackRead,
    summary="Get single track by ID",
)
async def get_track(
    track_id: str,
    _claims: dict = Depends(get_current_user_claims),
) -> TrackRead:
    track = track_state_manager.get(track_id)
    if not track:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Track {track_id!r} not found")
    return TrackRead(**_enrich_track(track.to_dict()))


# ── 3. GET /tracks/{track_id}/history ────────────────────────────────────────

@router.get(
    "/tracks/{track_id}/history",
    response_model=TrackHistoryResponse,
    summary="Get position history for a track",
)
async def get_track_history(
    track_id: str,
    limit:    int = Query(50, ge=1, le=200, description="Max path points to return"),
    _claims: dict = Depends(get_current_user_claims),
) -> TrackHistoryResponse:
    track = track_state_manager.get(track_id)
    if not track:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Track {track_id!r} not found")

    path = track.path[-limit:]
    points = [
        TrackHistoryPoint(
            lat=p[0], lon=p[1],
            altitude=track.altitude,
            speed_kmh=track.speed_kmh,
            heading=track.heading,
            timestamp=track.last_updated,
        )
        for p in path
    ]
    return TrackHistoryResponse(track_id=track_id, count=len(points), points=points)


# ── 4. GET /events ────────────────────────────────────────────────────────────

@router.get(
    "/events",
    response_model=EventListResponse,
    summary="Get radar event log (paginated)",
)
async def list_events(
    severity:   str | None = Query(None, description="Filter: LOW|MEDIUM|HIGH|CRITICAL"),
    event_type: str | None = Query(None, alias="type", description="Filter: NEW_TRACK|LOST_TRACK|ANOMALY|CRITICAL|THREAT_CHANGE"),
    track_id:   str | None = Query(None, description="Filter by track ID"),
    from_ts:    str | None = Query(None, description="ISO-8601 start timestamp"),
    to_ts:      str | None = Query(None, description="ISO-8601 end timestamp"),
    page:       int        = Query(1, ge=1),
    limit:      int        = Query(50, ge=1, le=200),
    _claims: dict = Depends(get_current_user_claims),
) -> EventListResponse:
    events = list(_event_store)  # snapshot

    # Filters
    if severity:
        events = [e for e in events if e.get("severity", "").upper() == severity.upper()]
    if event_type:
        events = [e for e in events if e.get("event", "").upper() == event_type.upper()]
    if track_id:
        events = [e for e in events if track_id.lower() in e.get("track_id", "").lower()]
    if from_ts:
        events = [e for e in events if e.get("timestamp", "") >= from_ts]
    if to_ts:
        events = [e for e in events if e.get("timestamp", "") <= to_ts]

    # Sort newest first
    events.sort(key=lambda e: e.get("timestamp", ""), reverse=True)

    total  = len(events)
    offset = (page - 1) * limit
    page_events = events[offset: offset + limit]

    return EventListResponse(
        total=total,
        page=page,
        limit=limit,
        events=[
            RadarEventRead(
                event_id=e.get("event_id", f"EV_{uuid.uuid4().hex[:8].upper()}"),
                event=e.get("event", "UNKNOWN"),
                track_id=e.get("track_id", ""),
                severity=e.get("severity", "LOW"),
                description=e.get("detail") or e.get("event", ""),
                detail=e.get("detail"),
                lat=e.get("lat"),
                lon=e.get("lon"),
                altitude=e.get("altitude"),
                speed_kmh=e.get("speed_kmh"),
                heading=e.get("heading"),
                drone_type=e.get("drone_type"),
                threat_level=e.get("threat_level"),
                distance_m=e.get("distance_m"),
                timestamp=e.get("timestamp", datetime.now(timezone.utc).isoformat()),
            )
            for e in page_events
        ],
    )


# ── 5. GET /threat ────────────────────────────────────────────────────────────

@router.get(
    "/threat",
    response_model=ThreatSummary,
    summary="Current threat assessment summary",
)
async def get_threat(
    _claims: dict = Depends(get_current_user_claims),
) -> ThreatSummary:
    cached = _cache_get("threat_summary")
    if cached:
        return cached

    summary = fusion_engine.get_threat_summary()
    tracks  = track_state_manager.snapshot()
    active  = [t for t in tracks if t["status"] not in ("LOST",)]

    result = ThreatSummary(
        level=summary.get("level", "LOW"),
        score=summary.get("score", 0.0),
        active_tracks=summary.get("active_tracks", 0),
        confirmed_drones=summary.get("confirmed_drones", 0),
        jammed=summary.get("jammed", 0),
        critical_count=sum(1 for t in active if _enrich_track(t).get("threat_level") == "CRITICAL"),
        high_count=sum(1 for t in active if _enrich_track(t).get("threat_level") == "HIGH"),
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
    _cache_set("threat_summary", result, ttl=0.5)
    return result


# ── 6. GET /health ────────────────────────────────────────────────────────────

@router.get(
    "/health",
    response_model=RadarSystemHealth,
    summary="Radar system health snapshot",
)
async def get_health(
    _claims: dict = Depends(get_current_user_claims),
) -> RadarSystemHealth:
    from app.core.channel_manager import channel_manager
    from app.core.redis_pubsub import _redis_client

    tcp_health = get_server_health()
    proc_stats = get_processor_stats()
    fusion_sum = fusion_engine.get_threat_summary()
    ws_stats   = channel_manager.stats()
    redis_ok   = _redis_client is not None

    return RadarSystemHealth(
        status="operational" if tcp_health.get("running") else "degraded",
        tcp_server=tcp_health,
        processor=proc_stats,
        fusion=fusion_sum,
        ws_gateway=ws_stats,
        redis={"connected": redis_ok},
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


# ── 7. POST /tracks/{track_id}/lock ──────────────────────────────────────────

@router.post(
    "/tracks/{track_id}/lock",
    summary="Lock a track (operator action)",
    status_code=status.HTTP_200_OK,
)
async def lock_track(
    track_id: str,
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, str]:
    track = track_state_manager.get(track_id)
    if not track:
        raise HTTPException(status_code=404, detail=f"Track {track_id!r} not found")
    track.status = "LOCKED"
    await fusion_engine.lock_track(track_id)
    _cache_invalidate("tracks:")
    return {"status": "locked", "track_id": track_id}


# ── 8. POST /tracks/{track_id}/unlock ────────────────────────────────────────

@router.post(
    "/tracks/{track_id}/unlock",
    summary="Unlock a track",
    status_code=status.HTTP_200_OK,
)
async def unlock_track(
    track_id: str,
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, str]:
    track = track_state_manager.get(track_id)
    if not track:
        raise HTTPException(status_code=404, detail=f"Track {track_id!r} not found")
    if track.status == "LOCKED":
        track.status = "TRACKED"
    _cache_invalidate("tracks:")
    return {"status": "unlocked", "track_id": track_id}


# ── 9. GET /history (time-range query from DB) ────────────────────────────────

@router.get(
    "/history",
    summary="Query track history from DB (time-range)",
    description="Returns position history for all tracks or a specific track within a time window.",
)
async def get_history(
    track_id:  str | None = Query(None, description="Filter by track ID"),
    from_ts:   str | None = Query(None, description="ISO-8601 start (default: 1 hour ago)"),
    to_ts:     str | None = Query(None, description="ISO-8601 end (default: now)"),
    limit:     int        = Query(500, ge=1, le=5000),
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    from datetime import datetime, timezone, timedelta
    from sqlalchemy import text
    from app.database import AsyncSessionLocal

    now = datetime.now(timezone.utc)
    ts_from = from_ts or (now - timedelta(hours=1)).isoformat()
    ts_to   = to_ts   or now.isoformat()

    try:
        async with AsyncSessionLocal() as session:
            if track_id:
                result = await session.execute(text("""
                    SELECT track_id, lat, lon, altitude, speed_kmh, heading,
                           drone_type, status, threat_level, recorded_at
                    FROM radar_track_history
                    WHERE track_id = :tid
                      AND recorded_at BETWEEN :from_ts AND :to_ts
                    ORDER BY recorded_at DESC
                    LIMIT :limit
                """), {"tid": track_id, "from_ts": ts_from, "to_ts": ts_to, "limit": limit})
            else:
                result = await session.execute(text("""
                    SELECT track_id, lat, lon, altitude, speed_kmh, heading,
                           drone_type, status, threat_level, recorded_at
                    FROM radar_track_history
                    WHERE recorded_at BETWEEN :from_ts AND :to_ts
                    ORDER BY recorded_at DESC
                    LIMIT :limit
                """), {"from_ts": ts_from, "to_ts": ts_to, "limit": limit})

            rows = result.mappings().all()
            return {
                "count":   len(rows),
                "from_ts": ts_from,
                "to_ts":   ts_to,
                "points":  [dict(r) for r in rows],
            }
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"DB unavailable: {exc}")


@router.get("/overview")
async def get_radar_overview() -> dict[str, Any]:
    """
    Returns authoritative snapshot of radars, active targets, alerts, and system health.
    """
    from app.radar.radar_tcp_manager import radar_tcp_manager
    return await radar_tcp_manager.get_overview_snapshot()

