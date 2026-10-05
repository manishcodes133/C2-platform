"""
RadarRepository — PostgreSQL access layer for multi-radar tracks.
Single source of truth for /ws/multi-radar and debug endpoints.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text

from app.database import AsyncSessionLocal
from app.logging_config import logger

STALE_TRACK_SECONDS = 30  # tracks updated within last 30s are considered active


class RadarRepository:
    """Async PostgreSQL repository for radar_tracks / radar_track_history."""

    async def ensure_schema(self) -> None:
        """Idempotent table + column setup when Alembic has not run."""
        now = datetime.now(timezone.utc)
        part_name = f"radar_track_history_{now.year}_{now.month:02d}"
        start = f"{now.year}-{now.month:02d}-01"
        if now.month == 12:
            end = f"{now.year + 1}-01-01"
        else:
            end = f"{now.year}-{now.month + 1:02d}-01"

        async with AsyncSessionLocal() as session:
            async with session.begin():
                # ── Create radar_tracks if it doesn't exist ────────────────
                await session.execute(text("""
                    CREATE TABLE IF NOT EXISTS radar_tracks (
                        track_id            VARCHAR(128) PRIMARY KEY,
                        radar_id            VARCHAR(16),
                        lat                 DOUBLE PRECISION NOT NULL DEFAULT 0,
                        lon                 DOUBLE PRECISION NOT NULL DEFAULT 0,
                        altitude            DOUBLE PRECISION DEFAULT 0,
                        speed_kmh           DOUBLE PRECISION DEFAULT 0,
                        heading             DOUBLE PRECISION DEFAULT 0,
                        signal_dbm          DOUBLE PRECISION,
                        drone_type          VARCHAR(64) DEFAULT 'UNKNOWN',
                        status              VARCHAR(32) DEFAULT 'TRACKED',
                        threat_level        VARCHAR(16) DEFAULT 'LOW',
                        distance_m          DOUBLE PRECISION,
                        source_port         INTEGER,
                        source              VARCHAR(32) DEFAULT 'simulator',
                        is_approaching      BOOLEAN DEFAULT FALSE,
                        in_restricted_zone  BOOLEAN DEFAULT FALSE,
                        anomalies           JSONB DEFAULT '[]'::jsonb,
                        last_updated        TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                        update_count        INTEGER DEFAULT 0
                    )
                """))

                # ── Create radar_track_history (partitioned) ───────────────
                await session.execute(text("""
                    CREATE TABLE IF NOT EXISTS radar_track_history (
                        id          BIGSERIAL,
                        track_id    VARCHAR(128) NOT NULL,
                        lat         DOUBLE PRECISION NOT NULL DEFAULT 0,
                        lon         DOUBLE PRECISION NOT NULL DEFAULT 0,
                        altitude    DOUBLE PRECISION DEFAULT 0,
                        speed_kmh   DOUBLE PRECISION DEFAULT 0,
                        heading     DOUBLE PRECISION DEFAULT 0,
                        signal_dbm  DOUBLE PRECISION,
                        drone_type  VARCHAR(64) DEFAULT 'UNKNOWN',
                        status      VARCHAR(32) DEFAULT 'TRACKED',
                        threat_level VARCHAR(16) DEFAULT 'LOW',
                        recorded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                        PRIMARY KEY (id, recorded_at)
                    ) PARTITION BY RANGE (recorded_at)
                """))

                # ── Create radar_events ────────────────────────────────────
                await session.execute(text("""
                    CREATE TABLE IF NOT EXISTS radar_events (
                        event_id    VARCHAR(32) PRIMARY KEY,
                        event_type  VARCHAR(32) NOT NULL,
                        track_id    VARCHAR(128),
                        severity    VARCHAR(16) DEFAULT 'LOW',
                        description TEXT,
                        detail      TEXT,
                        lat         DOUBLE PRECISION,
                        lon         DOUBLE PRECISION,
                        altitude    DOUBLE PRECISION,
                        speed_kmh   DOUBLE PRECISION,
                        drone_type  VARCHAR(64),
                        threat_level VARCHAR(16),
                        distance_m  DOUBLE PRECISION,
                        occurred_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                    )
                """))

                # ── Create radar_system_metrics ────────────────────────────
                await session.execute(text("""
                    CREATE TABLE IF NOT EXISTS radar_system_metrics (
                        id              BIGSERIAL PRIMARY KEY,
                        active_tracks   INTEGER DEFAULT 0,
                        messages_per_sec DOUBLE PRECISION DEFAULT 0,
                        queue_depth     INTEGER DEFAULT 0,
                        events_total    INTEGER DEFAULT 0,
                        dropped_total   INTEGER DEFAULT 0,
                        recorded_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                    )
                """))

                # ── Add missing columns (idempotent) ───────────────────────
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS radar_id VARCHAR(64)
                """))
                try:
                    await session.execute(text("""
                        ALTER TABLE radar_tracks
                            ALTER COLUMN radar_id TYPE VARCHAR(64)
                    """))
                except Exception:
                    pass
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS source_port INTEGER
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS source VARCHAR(32) DEFAULT 'simulator'
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS is_approaching BOOLEAN DEFAULT FALSE
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS in_restricted_zone BOOLEAN DEFAULT FALSE
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS anomalies JSONB DEFAULT '[]'::jsonb
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS update_count INTEGER DEFAULT 0
                """))
                await session.execute(text("""
                    ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS distance_m DOUBLE PRECISION
                """))

                # ── Indexes ────────────────────────────────────────────────
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS idx_radar_tracks_radar_id
                        ON radar_tracks(radar_id)
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS idx_radar_tracks_last_updated
                        ON radar_tracks(last_updated DESC)
                """))

                # ── Monthly partition for history ──────────────────────────
                try:
                    await session.execute(text(f"""
                        CREATE TABLE IF NOT EXISTS {part_name}
                            PARTITION OF radar_track_history
                            FOR VALUES FROM ('{start}') TO ('{end}')
                    """))
                except Exception:
                    pass  # partition may already exist

    async def upsert_tracks_batch(self, rows: list[dict[str, Any]]) -> int:
        if not rows:
            return 0

        upsert_sql = text("""
            INSERT INTO radar_tracks (
                track_id, radar_id, lat, lon, altitude, speed_kmh, heading,
                signal_dbm, drone_type, status, threat_level, distance_m,
                source_port, source, is_approaching, in_restricted_zone,
                anomalies, last_updated, update_count
            ) VALUES (
                :track_id, :radar_id, :lat, :lon, :altitude, :speed_kmh, :heading,
                :signal_dbm, :drone_type, :status, :threat_level, :distance_m,
                :source_port, :source, :is_approaching, :in_restricted_zone,
                CAST(:anomalies AS jsonb), :last_updated, 1
            )
            ON CONFLICT (track_id) DO UPDATE SET
                radar_id           = EXCLUDED.radar_id,
                lat                = EXCLUDED.lat,
                lon                = EXCLUDED.lon,
                altitude           = EXCLUDED.altitude,
                speed_kmh          = EXCLUDED.speed_kmh,
                heading            = EXCLUDED.heading,
                signal_dbm         = EXCLUDED.signal_dbm,
                drone_type         = EXCLUDED.drone_type,
                status             = EXCLUDED.status,
                threat_level       = EXCLUDED.threat_level,
                distance_m         = EXCLUDED.distance_m,
                source_port        = EXCLUDED.source_port,
                source             = EXCLUDED.source,
                is_approaching     = EXCLUDED.is_approaching,
                in_restricted_zone = EXCLUDED.in_restricted_zone,
                anomalies          = EXCLUDED.anomalies,
                last_updated       = EXCLUDED.last_updated,
                update_count       = radar_tracks.update_count + 1
        """)

        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    for row in rows:
                        await session.execute(upsert_sql, row)
            return len(rows)
        except Exception as exc:
            logger.exception("radar_repository.upsert_tracks_batch failed")
            from app.services.radar.pipeline_debug import log_db_error

            log_db_error(exc, "upsert_tracks_batch")
            raise

    async def insert_history_batch(self, rows: list[dict[str, Any]]) -> int:
        if not rows:
            return 0

        insert_sql = text("""
            INSERT INTO radar_track_history (
                track_id, lat, lon, altitude, speed_kmh, heading,
                signal_dbm, drone_type, status, threat_level, recorded_at
            ) VALUES (
                :track_id, :lat, :lon, :altitude, :speed_kmh, :heading,
                :signal_dbm, :drone_type, :status, :threat_level, :recorded_at
            )
        """)

        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    for row in rows:
                        await session.execute(insert_sql, row)
            return len(rows)
        except Exception as exc:
            logger.exception("radar_repository.insert_history_batch failed")
            from app.services.radar.pipeline_debug import log_db_error

            log_db_error(exc, "insert_history_batch")
            raise

    async def fetch_multi_radar_buckets(
        self,
        stale_seconds: int = STALE_TRACK_SECONDS,
    ) -> dict[str, list[dict[str, Any]]]:
        """Load active tracks grouped by radar_id for WebSocket broadcast."""
        buckets: dict[str, list[dict[str, Any]]] = {}

        query = text("""
            SELECT
                track_id, radar_id, lat, lon, altitude, speed_kmh, heading,
                signal_dbm, drone_type, status, threat_level, distance_m,
                source_port, source, last_updated
            FROM radar_tracks
            WHERE last_updated > NOW() - (:secs * INTERVAL '1 second')
            ORDER BY last_updated DESC
            LIMIT 800
        """)

        async with AsyncSessionLocal() as session:
            result = await session.execute(query, {"secs": stale_seconds})
            cols = result.keys()
            for row in result.fetchall():
                t = dict(zip(cols, row))
                rid = str(t.get("radar_id") or "RADAR")
                if rid not in buckets:
                    buckets[rid] = []
                if t.get("last_updated"):
                    t["last_updated"] = str(t["last_updated"])
                t["radar_id"] = rid
                t["speed_kmh"] = float(t.get("speed_kmh") or 0)
                buckets[rid].append(t)

        return buckets

    async def count_by_radar(self) -> dict[str, int]:
        query = text("""
            SELECT COALESCE(radar_id, 'UNKNOWN') AS radar_id, COUNT(*) AS cnt
            FROM radar_tracks
            GROUP BY COALESCE(radar_id, 'UNKNOWN')
            ORDER BY radar_id
        """)
        async with AsyncSessionLocal() as session:
            rows = await session.execute(query)
            return {r[0]: r[1] for r in rows.fetchall()}

    async def fetch_recent_tracks(self, limit: int = 50) -> list[dict[str, Any]]:
        query = text("""
            SELECT track_id, radar_id, source_port, lat, lon, speed_kmh, heading,
                   threat_level, status, last_updated
            FROM radar_tracks
            ORDER BY last_updated DESC
            LIMIT :limit
        """)
        async with AsyncSessionLocal() as session:
            result = await session.execute(query, {"limit": limit})
            cols = result.keys()
            out = []
            for row in result.fetchall():
                d = dict(zip(cols, row))
                if d.get("last_updated"):
                    d["last_updated"] = str(d["last_updated"])
                out.append(d)
            return out

    async def fetch_recent_events(self, limit: int = 30) -> list[dict[str, Any]]:
        """Fetch latest alerts/events from radar_events table for WebSocket broadcast."""
        query = text("""
            SELECT event_id, event_type, track_id, severity, description, detail,
                   lat, lon, altitude, speed_kmh, drone_type, threat_level,
                   distance_m, occurred_at
            FROM radar_events
            ORDER BY occurred_at DESC
            LIMIT :limit
        """)
        try:
            async with AsyncSessionLocal() as session:
                result = await session.execute(query, {"limit": limit})
                cols = result.keys()
                out = []
                for row in result.fetchall():
                    d = dict(zip(cols, row))
                    if d.get("occurred_at"):
                        d["occurred_at"] = str(d["occurred_at"])
                    out.append(d)
                return out
        except Exception:
            return []

    async def purge_stale_tracks(self, stale_seconds: int = 60) -> int:
        """Remove tracks not updated recently (keeps DB lean)."""
        q = text("""
            DELETE FROM radar_tracks
            WHERE last_updated < NOW() - (:secs * INTERVAL '1 second')
        """)
        async with AsyncSessionLocal() as session:
            async with session.begin():
                result = await session.execute(q, {"secs": stale_seconds})
                return result.rowcount or 0


def _infer_radar_id(track_id: str) -> str:
    tid = track_id or ""
    if tid.startswith("RADAR_1") or tid.startswith("R1_"):
        return "RADAR_1"
    if tid.startswith("RADAR_2") or tid.startswith("R2_"):
        return "RADAR_2"
    if tid.startswith("RADAR_3") or tid.startswith("R3_"):
        return "RADAR_3"
    if tid.startswith("RADAR_4") or tid.startswith("R4_"):
        return "RADAR_4"
    return "RADAR_1"


radar_repository = RadarRepository()
