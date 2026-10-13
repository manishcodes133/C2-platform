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

STALE_TRACK_SECONDS = 15  # tracks updated within last 15s are considered active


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

                # ── Create radar_detection_events ──────────────────────────
                await session.execute(text("""
                    CREATE TABLE IF NOT EXISTS radar_detection_events (
                        event_id            VARCHAR(64) PRIMARY KEY,
                        radar_id            VARCHAR(64) NOT NULL,
                        radar_name          VARCHAR(128) NOT NULL DEFAULT 'Unnamed Radar',
                        target_id           VARCHAR(128) NOT NULL,
                        classification      VARCHAR(64) NOT NULL DEFAULT 'UNKNOWN',
                        range_km            DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        range_m             DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        speed_kmh           DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        speed_mps           DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        bearing_deg         DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        elevation_deg       DOUBLE PRECISION DEFAULT 0.0,
                        heading_deg         DOUBLE PRECISION DEFAULT 0.0,
                        lat                 DOUBLE PRECISION,
                        lon                 DOUBLE PRECISION,
                        altitude_m          DOUBLE PRECISION DEFAULT 0.0,
                        confidence          DOUBLE PRECISION DEFAULT 0.85,
                        signal_dbm          DOUBLE PRECISION,
                        track_status        VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
                        source_timestamp    TIMESTAMP WITH TIME ZONE NOT NULL,
                        ingested_at         TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        last_seen           TIMESTAMP WITH TIME ZONE,
                        raw_payload         JSONB DEFAULT '{}'::jsonb
                    )
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS ix_radar_det_ev_radar_id ON radar_detection_events(radar_id)
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS ix_radar_det_ev_target_id ON radar_detection_events(target_id)
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS ix_radar_det_ev_source_timestamp ON radar_detection_events(source_timestamp DESC)
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS ix_radar_det_ev_radar_ts ON radar_detection_events(radar_id, source_timestamp DESC)
                """))
                await session.execute(text("""
                    CREATE INDEX IF NOT EXISTS ix_radar_det_ev_target_ts ON radar_detection_events(target_id, source_timestamp DESC)
                """))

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

    async def insert_detection_events_batch(self, rows: list[dict[str, Any]]) -> int:
        """Persist individual detection event records to radar_detection_events."""
        if not rows:
            return 0

        insert_sql = text("""
            INSERT INTO radar_detection_events (
                event_id, radar_id, radar_name, target_id, classification,
                range_km, range_m, speed_kmh, speed_mps, bearing_deg,
                elevation_deg, heading_deg, lat, lon, altitude_m,
                confidence, signal_dbm, track_status, source_timestamp,
                ingested_at, last_seen, raw_payload
            ) VALUES (
                :event_id, :radar_id, :radar_name, :target_id, :classification,
                :range_km, :range_m, :speed_kmh, :speed_mps, :bearing_deg,
                :elevation_deg, :heading_deg, :lat, :lon, :altitude_m,
                :confidence, :signal_dbm, :track_status, :source_timestamp,
                :ingested_at, :last_seen, CAST(:raw_payload AS jsonb)
            )
            ON CONFLICT (event_id) DO NOTHING
        """)

        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    for row in rows:
                        await session.execute(insert_sql, row)
            return len(rows)
        except Exception as exc:
            logger.exception("radar_repository.insert_detection_events_batch failed")
            return 0

    async def fetch_detection_events(
        self,
        start_time: datetime | None = None,
        end_time: datetime | None = None,
        radar_id: str | None = None,
        target_id: str | None = None,
        classification: str | None = None,
        track_status: str | None = None,
        min_range_km: float | None = None,
        max_range_km: float | None = None,
        min_speed_kmh: float | None = None,
        max_speed_kmh: float | None = None,
        sort_by: str = "timestamp",
        sort_dir: str = "desc",
        page: int = 1,
        page_size: int = 25,
    ) -> dict[str, Any]:
        """Fetch paginated radar detection events with multi-criteria filtering and stable sorting."""
        conditions = []
        params: dict[str, Any] = {}

        if start_time:
            conditions.append("source_timestamp >= :start_time")
            params["start_time"] = start_time
        if end_time:
            conditions.append("source_timestamp <= :end_time")
            params["end_time"] = end_time
        if radar_id and radar_id.strip() and radar_id.upper() != "ALL":
            conditions.append("radar_id = :radar_id")
            params["radar_id"] = radar_id.strip()
        if target_id and target_id.strip():
            conditions.append("target_id ILIKE :target_id")
            params["target_id"] = f"%{target_id.strip()}%"
        if classification and classification.strip() and classification.upper() != "ALL":
            conditions.append("classification = :classification")
            params["classification"] = classification.strip().upper()
        if track_status and track_status.strip() and track_status.upper() != "ALL":
            conditions.append("track_status = :track_status")
            params["track_status"] = track_status.strip().upper()
        if min_range_km is not None:
            conditions.append("range_km >= :min_range_km")
            params["min_range_km"] = float(min_range_km)
        if max_range_km is not None:
            conditions.append("range_km <= :max_range_km")
            params["max_range_km"] = float(max_range_km)
        if min_speed_kmh is not None:
            conditions.append("speed_kmh >= :min_speed_kmh")
            params["min_speed_kmh"] = float(min_speed_kmh)
        if max_speed_kmh is not None:
            conditions.append("speed_kmh <= :max_speed_kmh")
            params["max_speed_kmh"] = float(max_speed_kmh)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

        sort_col_map = {
            "timestamp": "source_timestamp",
            "source_timestamp": "source_timestamp",
            "radar_name": "radar_name",
            "radar_id": "radar_id",
            "target_id": "target_id",
            "classification": "classification",
            "range": "range_km",
            "range_km": "range_km",
            "speed": "speed_kmh",
            "speed_kmh": "speed_kmh",
            "bearing": "bearing_deg",
            "bearing_deg": "bearing_deg",
            "elevation": "elevation_deg",
            "elevation_deg": "elevation_deg",
            "confidence": "confidence",
            "track_status": "track_status",
            "last_seen": "last_seen",
        }
        order_col = sort_col_map.get(sort_by.lower(), "source_timestamp")
        direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

        limit = max(1, min(page_size, 500))
        offset = max(0, (page - 1) * limit)
        params["limit"] = limit
        params["offset"] = offset

        count_sql = text(f"SELECT COUNT(*) FROM radar_detection_events {where_clause}")
        query_sql = text(f"""
            SELECT
                event_id, radar_id, radar_name, target_id, classification,
                range_km, range_m, speed_kmh, speed_mps, bearing_deg,
                elevation_deg, heading_deg, lat, lon, altitude_m,
                confidence, signal_dbm, track_status, source_timestamp,
                ingested_at, last_seen
            FROM radar_detection_events
            {where_clause}
            ORDER BY {order_col} {direction}, event_id DESC
            LIMIT :limit OFFSET :offset
        """)

        async with AsyncSessionLocal() as session:
            count_res = await session.execute(count_sql, params)
            total = count_res.scalar() or 0

            res = await session.execute(query_sql, params)
            cols = res.keys()
            items = []
            for r in res.fetchall():
                row_dict = dict(zip(cols, r))
                if row_dict.get("source_timestamp"):
                    row_dict["source_timestamp"] = row_dict["source_timestamp"].isoformat()
                if row_dict.get("ingested_at"):
                    row_dict["ingested_at"] = row_dict["ingested_at"].isoformat()
                if row_dict.get("last_seen"):
                    row_dict["last_seen"] = row_dict["last_seen"].isoformat()
                items.append(row_dict)

        total_pages = (total + limit - 1) // limit if limit > 0 else 1
        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": limit,
            "total_pages": total_pages,
        }

    async def fetch_detection_summary(
        self,
        start_time: datetime | None = None,
        end_time: datetime | None = None,
        radar_id: str | None = None,
    ) -> dict[str, Any]:
        """Aggregate detection statistics across radars and per reporting radar."""
        conditions = []
        params: dict[str, Any] = {}

        if start_time:
            conditions.append("source_timestamp >= :start_time")
            params["start_time"] = start_time
        if end_time:
            conditions.append("source_timestamp <= :end_time")
            params["end_time"] = end_time
        if radar_id and radar_id.strip() and radar_id.upper() != "ALL":
            conditions.append("radar_id = :radar_id")
            params["radar_id"] = radar_id.strip()

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

        overall_sql = text(f"""
            SELECT
                COUNT(*) AS total_events,
                COUNT(DISTINCT target_id) AS unique_targets,
                COUNT(DISTINCT radar_id) AS reporting_radars,
                COUNT(DISTINCT CASE WHEN track_status IN ('ACTIVE', 'TRACKED') THEN target_id END) AS active_tracks
            FROM radar_detection_events
            {where_clause}
        """)

        per_radar_sql = text(f"""
            SELECT
                radar_id,
                radar_name,
                COUNT(*) AS detection_events,
                COUNT(DISTINCT target_id) AS unique_targets,
                COUNT(DISTINCT CASE WHEN track_status IN ('ACTIVE', 'TRACKED') THEN target_id END) AS active_tracks,
                MAX(source_timestamp) AS last_detection
            FROM radar_detection_events
            {where_clause}
            GROUP BY radar_id, radar_name
            ORDER BY detection_events DESC
        """)

        async with AsyncSessionLocal() as session:
            ov_res = await session.execute(overall_sql, params)
            ov_row = ov_res.mappings().first() or {}

            pr_res = await session.execute(per_radar_sql, params)
            per_radar = []
            for r in pr_res.mappings().all():
                d = dict(r)
                if d.get("last_detection"):
                    d["last_detection"] = d["last_detection"].isoformat()
                per_radar.append(d)

        return {
            "total_events": int(ov_row.get("total_events") or 0),
            "unique_targets": int(ov_row.get("unique_targets") or 0),
            "active_tracks": int(ov_row.get("active_tracks") or 0),
            "reporting_radars": int(ov_row.get("reporting_radars") or 0),
            "per_radar": per_radar,
        }

    async def fetch_target_history(
        self,
        target_id: str,
        limit: int = 500,
    ) -> list[dict[str, Any]]:
        """Fetch chronological detection history observations for a specific target."""
        query = text("""
            SELECT
                event_id, radar_id, radar_name, target_id, classification,
                range_km, range_m, speed_kmh, speed_mps, bearing_deg,
                elevation_deg, heading_deg, lat, lon, altitude_m,
                confidence, signal_dbm, track_status, source_timestamp,
                ingested_at, last_seen
            FROM radar_detection_events
            WHERE target_id = :target_id
            ORDER BY source_timestamp ASC, ingested_at ASC
            LIMIT :limit
        """)

        async with AsyncSessionLocal() as session:
            res = await session.execute(query, {"target_id": target_id, "limit": limit})
            cols = res.keys()
            out = []
            for r in res.fetchall():
                d = dict(zip(cols, r))
                if d.get("source_timestamp"):
                    d["source_timestamp"] = d["source_timestamp"].isoformat()
                if d.get("ingested_at"):
                    d["ingested_at"] = d["ingested_at"].isoformat()
                if d.get("last_seen"):
                    d["last_seen"] = d["last_seen"].isoformat()
                out.append(d)
            return out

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

    async def purge_stale_tracks(self, stale_seconds: int = 15) -> int:
        """Remove tracks not updated recently (keeps DB lean)."""
        q = text("""
            DELETE FROM radar_tracks
            WHERE last_updated < NOW() - (:secs * INTERVAL '1 second')
        """)
        async with AsyncSessionLocal() as session:
            async with session.begin():
                result = await session.execute(q, {"secs": stale_seconds})
                return result.rowcount or 0

    async def purge_simulation_tracks(self, session_id: str | None = None) -> int:
        """Authoritatively purge all simulated tracks and transient simulation events."""
        q_tracks = text("""
            DELETE FROM radar_tracks
            WHERE source = 'simulator'
               OR track_id LIKE '%SIM%'
               OR track_id LIKE '%SIMULAT%'
        """)
        q_events = text("""
            DELETE FROM radar_events
            WHERE event_type = 'SIMULATION'
               OR drone_type = 'SIMULATION'
               OR track_id LIKE '%SIM%'
               OR description LIKE '%Simulation%'
        """)
        total_deleted = 0
        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    res_t = await session.execute(q_tracks)
                    res_e = await session.execute(q_events)
                    total_deleted = (res_t.rowcount or 0) + (res_e.rowcount or 0)
            print(f"[RADAR_DB_PURGE] Purged {total_deleted} simulated tracks/events")
        except Exception as exc:
            print(f"[RADAR_DB_PURGE] Error purging simulation tracks: {exc}")
        return total_deleted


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
