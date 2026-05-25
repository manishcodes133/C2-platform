"""Debug endpoints for multi-radar ingestion pipeline."""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/debug", tags=["radar-debug"])


@router.get("/tcp")
async def debug_tcp() -> dict:
    from app.radar.multi_simulator_client import get_multi_client_status
    from app.services.radar.pipeline_debug import snapshot

    return {
        "tcp_clients": get_multi_client_status(),
        "pipeline": snapshot(),
    }


@router.get("/parser")
async def debug_parser() -> dict:
    from app.services.radar.pipeline_debug import snapshot

    return {"parser": snapshot()["parser_recent"], "counters": snapshot()["counters"]}


@router.get("/buffer")
async def debug_buffer() -> dict:
    from app.services.radar.db_writer import get_writer_stats
    from app.services.radar.pipeline_debug import snapshot

    return {
        "writer": get_writer_stats(),
        "buffer_log": snapshot()["buffer_recent"],
        "counters": snapshot()["counters"],
    }


@router.get("/db")
async def debug_db() -> dict:
    from app.database import AsyncSessionLocal
    from app.services.radar.db_writer import get_writer_stats
    from app.services.radar.pipeline_debug import snapshot
    from app.services.radar.radar_repository import radar_repository
    from sqlalchemy import text

    out: dict = {
        "writer_stats": get_writer_stats(),
        "db_errors": snapshot()["db_errors_recent"],
    }
    try:
        async with AsyncSessionLocal() as session:
            total = (
                await session.execute(text("SELECT COUNT(*) FROM radar_tracks"))
            ).scalar()
            by_radar = await session.execute(text("""
                SELECT COALESCE(radar_id, 'UNKNOWN') AS radar_id, COUNT(*) AS cnt
                FROM radar_tracks GROUP BY 1 ORDER BY 1
            """))
            hist = (await session.execute(text("""
                SELECT COUNT(*) FROM radar_track_history
                WHERE recorded_at > NOW() - INTERVAL '60 seconds'
            """))).scalar()
            out["total_tracks"] = total
            out["per_radar"] = {r[0]: r[1] for r in by_radar.fetchall()}
            out["history_last_60s"] = hist
            out["sample"] = await radar_repository.fetch_recent_tracks(5)
    except Exception as exc:
        out["error"] = str(exc)
    return out


@router.get("/tcp-connections")
async def debug_tcp_connections() -> dict:
    from app.radar.multi_simulator_client import get_multi_client_status
    from app.radar.tcp_server import get_server_health

    return {
        "simulator_clients": get_multi_client_status(),
        "live_tcp_server": get_server_health(),
    }


@router.get("/active-radars")
async def debug_active_radars() -> dict:
    from app.services.radar.radar_repository import radar_repository

    buckets = await radar_repository.fetch_multi_radar_buckets()
    return {
        "active_radars": {
            rid: {
                "track_count": len(tracks),
                "sample": tracks[:5],
            }
            for rid, tracks in buckets.items()
        },
        "total_active": sum(len(tracks) for tracks in buckets.values()),
    }


@router.get("/port-mapping")
async def debug_port_mapping() -> dict:
    from app.radar.multi_simulator_client import RADAR_NODES
    from app.radar.tcp_server import RADAR_TCP_HOST, RADAR_TCP_PORT

    return {
        "simulator_ports": RADAR_NODES,
        "live_tcp_server": {"host": RADAR_TCP_HOST, "port": RADAR_TCP_PORT},
    }


@router.get("/radar-tracks")
async def debug_radar_tracks(limit: int = 20) -> dict:
    """
    Full pipeline health check — DB counts, WS bucket sizes, recent tracks.
    Use this to verify simulator data is reaching PostgreSQL.
    """
    from app.services.radar.radar_repository import radar_repository

    tracks = await radar_repository.fetch_recent_tracks(limit=limit)
    counts = await radar_repository.count_by_radar()
    buckets = await radar_repository.fetch_multi_radar_buckets()
    return {
        "counts_by_radar": counts,
        "ws_bucket_sizes": {k: len(v) for k, v in buckets.items()},
        "total_active_tracks": sum(len(v) for v in buckets.values()),
        "tracks": tracks,
    }


@router.get("/validation-test")
async def debug_validation_test() -> dict:
    """
    Test the full parse → validate pipeline with a synthetic simulator track.
    Returns pass/fail and the reason for any rejection.
    """
    import json
    from datetime import datetime, timezone
    from app.radar.parser import parse_line

    test_track = {
        "track_id": "RADAR_1_TEST_001",
        "lat": 12.9716,
        "lon": 77.5946,
        "altitude": 150.0,
        "speed": 45.0,
        "heading": 270.0,
        "signal_strength": -75.0,
        "drone_type": "DRONE",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": "simulator",
        "radar_id": "RADAR_1",
    }

    result = parse_line(json.dumps(test_track), source_addr="RADAR_1", source="simulator")
    return {
        "test_track": test_track,
        "ok": result.ok,
        "error": result.error,
        "parsed_data": result.data if result.ok else None,
    }


# ── Port 9100 specific debug endpoints ────────────────────────────────────────

@router.get("/radar-9100/raw")
async def debug_radar_9100_raw() -> dict:
    """
    [RADAR-9100] Live connection status and raw packet stats.
    Verifies: TCP connected, packets received, parse errors.
    """
    from app.radar.multi_simulator_client import get_multi_client_status
    from app.services.radar.pipeline_debug import snapshot

    status = get_multi_client_status()
    radar_1 = status.get("radars", {}).get("RADAR_1", {})
    pipe = snapshot()

    return {
        "endpoint": "RADAR_1 (port 9100)",
        "connected": radar_1.get("connected", False),
        "host": radar_1.get("host", "unknown"),
        "port": radar_1.get("port", 9100),
        "packets_received": radar_1.get("packets_received", 0),
        "packets_queued": radar_1.get("packets_queued", 0),
        "packets_buffered": radar_1.get("packets_buffered", 0),
        "packets_dropped": radar_1.get("packets_dropped", 0),
        "parse_errors": radar_1.get("parse_errors", 0),
        "validation_errors": radar_1.get("validation_errors", 0),
        "reconnect_count": radar_1.get("reconnect_count", 0),
        "last_packet_at": radar_1.get("last_packet_at"),
        "last_error": radar_1.get("last_error"),
        "pipeline_counters": pipe.get("counters", {}),
        "diagnosis": _diagnose_9100(radar_1),
    }


def _diagnose_9100(radar_1: dict) -> list[str]:
    """Diagnose common issues with port 9100 connection."""
    issues = []
    if not radar_1.get("connected"):
        issues.append("❌ NOT CONNECTED to port 9100 — is simulator running? python backend/tools/multi_radar_simulator.py")
    if radar_1.get("packets_received", 0) == 0:
        issues.append("❌ NO PACKETS RECEIVED — check simulator is streaming")
    if radar_1.get("validation_errors", 0) > radar_1.get("packets_received", 1) * 0.5:
        issues.append(f"⚠️ HIGH VALIDATION ERRORS: {radar_1.get('validation_errors')} — check packet format")
    if radar_1.get("packets_dropped", 0) > 0:
        issues.append(f"⚠️ PACKETS DROPPED: {radar_1.get('packets_dropped')} — queue may be full")
    if not issues:
        issues.append(f"✅ RADAR_1 healthy — {radar_1.get('packets_received', 0)} packets received")
    return issues


@router.get("/radar-9100/tracks")
async def debug_radar_9100_tracks(limit: int = 20) -> dict:
    """
    [RADAR-9100] Tracks from RADAR_1 (port 9100) in PostgreSQL.
    Verifies: DB storage working, tracks visible.
    """
    from app.database import AsyncSessionLocal
    from app.services.radar.db_writer import get_writer_stats
    from sqlalchemy import text

    writer = get_writer_stats()
    out: dict = {
        "endpoint": "RADAR_1 (port 9100)",
        "writer_stats": writer,
        "tracks": [],
        "total_radar_1_tracks": 0,
        "last_updated": None,
    }

    try:
        async with AsyncSessionLocal() as session:
            # Count RADAR_1 tracks
            count_row = await session.execute(text("""
                SELECT COUNT(*) FROM radar_tracks
                WHERE radar_id = 'RADAR_1'
                   OR track_id LIKE 'RADAR_1%'
            """))
            out["total_radar_1_tracks"] = count_row.scalar()

            # Last update time
            last_row = await session.execute(text("""
                SELECT MAX(last_updated) FROM radar_tracks
                WHERE radar_id = 'RADAR_1' OR track_id LIKE 'RADAR_1%'
            """))
            last = last_row.scalar()
            out["last_updated"] = str(last) if last else None

            # Recent tracks
            rows = await session.execute(text(f"""
                SELECT track_id, radar_id, lat, lon, altitude, speed_kmh,
                       heading, drone_type, threat_level, status, last_updated
                FROM radar_tracks
                WHERE radar_id = 'RADAR_1' OR track_id LIKE 'RADAR_1%'
                ORDER BY last_updated DESC
                LIMIT {min(limit, 100)}
            """))
            cols = ["track_id", "radar_id", "lat", "lon", "altitude", "speed_kmh",
                    "heading", "drone_type", "threat_level", "status", "last_updated"]
            tracks = [dict(zip(cols, r)) for r in rows.fetchall()]
            for t in tracks:
                if t.get("last_updated"):
                    t["last_updated"] = str(t["last_updated"])
            out["tracks"] = tracks

            # Diagnosis
            if out["total_radar_1_tracks"] == 0:
                out["diagnosis"] = "❌ NO TRACKS IN DB — check TCP connection and simulator"
            else:
                import datetime as _dt
                if last and (
                    _dt.datetime.now(_dt.timezone.utc) - last.replace(tzinfo=_dt.timezone.utc)
                ).total_seconds() > 30:
                    out["diagnosis"] = f"⚠️ STALE DATA — last update {out['last_updated']}"
                else:
                    out["diagnosis"] = f"✅ {out['total_radar_1_tracks']} RADAR_1 tracks in DB"

    except Exception as exc:
        out["error"] = str(exc)
        out["diagnosis"] = f"❌ DB ERROR: {exc}"

    return out


# ── Requested debug endpoints ─────────────────────────────────────────────────

@router.get("/radar/raw")
async def debug_radar_raw() -> dict:
    """
    /debug/radar/raw — TCP connection status + raw packet counters for all 4 radars.
    Use this to verify simulator packets are being received.
    """
    from app.radar.multi_simulator_client import get_multi_client_status
    from app.services.radar.pipeline_debug import snapshot

    status = get_multi_client_status()
    pipe = snapshot()

    radars = status.get("radars", {})
    summary = []
    for rid, s in radars.items():
        connected = s.get("connected", False)
        received = s.get("packets_received", 0)
        errors = s.get("validation_errors", 0)
        host = s.get("host", "?")
        port = s.get("port", 0)
        icon = "✅" if connected and received > 0 else ("🔌" if connected else "❌")
        summary.append(
            f"{icon} {rid} {host}:{port} — "
            f"received={received} buffered={s.get('packets_buffered', 0)} "
            f"errors={errors} reconnects={s.get('reconnect_count', 0)}"
        )

    return {
        "summary": summary,
        "connected_count": status.get("connected_count", 0),
        "running": status.get("running", False),
        "radars": radars,
        "pipeline_counters": pipe.get("counters", {}),
        "tcp_recent": pipe.get("tcp_recent", []),
        "validation_recent": pipe.get("validation_recent", []),
    }


@router.get("/radar/tracks")
async def debug_radar_tracks_all(limit: int = 50) -> dict:
    """
    /debug/radar/tracks — Recent tracks from all 4 radars in PostgreSQL.
    Use this to verify DB storage is working.
    """
    from app.services.radar.radar_repository import radar_repository
    from app.services.radar.db_writer import get_writer_stats

    tracks = await radar_repository.fetch_recent_tracks(limit=limit)
    counts = await radar_repository.count_by_radar()
    buckets = await radar_repository.fetch_multi_radar_buckets()
    writer = get_writer_stats()

    total_active = sum(len(v) for v in buckets.values())
    diagnosis = []
    if total_active == 0:
        diagnosis.append("❌ NO ACTIVE TRACKS — simulator may not be connected or DB is empty")
    else:
        diagnosis.append(f"✅ {total_active} active tracks in DB (within last 30s)")

    for rid, cnt in counts.items():
        diagnosis.append(f"  {rid}: {cnt} total tracks")

    return {
        "diagnosis": diagnosis,
        "total_active_tracks": total_active,
        "counts_by_radar": counts,
        "ws_bucket_sizes": {k: len(v) for k, v in buckets.items()},
        "writer_stats": writer,
        "recent_tracks": tracks,
    }


@router.get("/radar/db-count")
async def debug_radar_db_count() -> dict:
    """
    /debug/radar/db-count — Quick DB row count for radar_tracks.
    SELECT COUNT(*) FROM radar_tracks must return > 0 when simulator is running.
    """
    from app.database import AsyncSessionLocal
    from app.services.radar.db_writer import get_writer_stats
    from sqlalchemy import text

    writer = get_writer_stats()
    out: dict = {"writer_stats": writer}

    try:
        async with AsyncSessionLocal() as session:
            total = (await session.execute(text("SELECT COUNT(*) FROM radar_tracks"))).scalar()
            active = (await session.execute(text("""
                SELECT COUNT(*) FROM radar_tracks
                WHERE last_updated > NOW() - INTERVAL '30 seconds'
            """))).scalar()
            per_radar = await session.execute(text("""
                SELECT COALESCE(radar_id, 'UNKNOWN'), COUNT(*), MAX(last_updated)
                FROM radar_tracks GROUP BY 1 ORDER BY 1
            """))
            per_radar_data = {
                r[0]: {"count": r[1], "last_seen": str(r[2]) if r[2] else None}
                for r in per_radar.fetchall()
            }

            out["total_tracks"] = total
            out["active_tracks_last_30s"] = active
            out["per_radar"] = per_radar_data

            if active == 0 and total == 0:
                out["diagnosis"] = "❌ DB EMPTY — simulator not connected or data not flowing"
            elif active == 0:
                out["diagnosis"] = f"⚠️ {total} total tracks but NONE in last 30s — simulator may have stopped"
            else:
                out["diagnosis"] = f"✅ {active} active tracks (last 30s) | {total} total"

    except Exception as exc:
        out["error"] = str(exc)
        out["diagnosis"] = f"❌ DB ERROR: {exc}"

    return out
