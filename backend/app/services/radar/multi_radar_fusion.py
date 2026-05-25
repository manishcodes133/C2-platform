"""
Multi-radar fusion broadcast — reads PostgreSQL and logs fusion/WS metrics.
Does not mutate in-memory WS state; /ws/multi-radar queries DB directly.
"""
from __future__ import annotations

from app.services.radar.radar_repository import radar_repository


async def get_db_multi_radar_state() -> dict[str, list[dict]]:
    """Load per-radar buckets from PostgreSQL (source of truth)."""
    return await radar_repository.fetch_multi_radar_buckets()


async def log_fusion_metrics() -> int:
    buckets = await get_db_multi_radar_state()
    total = sum(len(v) for v in buckets.values())
    if total:
        print(f"[FUSION] active_tracks={total}")
    return total
