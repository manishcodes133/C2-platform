"""
RadarIngestionService — Database-driven Radar TCP Ingestion Controller.
Coordinates with RadarTcpListenerManager to ensure listeners are bound
for all active Radar Assets in PostgreSQL.
"""

from __future__ import annotations

from typing import Any
from app.logging_config import logger
class RadarIngestionService:
    """Controls dynamic database-driven Radar TCP listeners."""

    def __init__(self) -> None:
        self._active = False

    async def start(self) -> dict[str, Any]:
        from app.radar.radar_tcp_manager import radar_tcp_manager
        await radar_tcp_manager.start()
        self._active = True
        health = radar_tcp_manager.get_health()
        logger.info("radar_ingestion", extra={"event": "started", "listeners": health.get("total_radars")})
        return {"status": "started", "ingestion": "dynamic_listeners", **health}

    async def ensure_running(self) -> dict[str, Any]:
        if not self._active:
            return await self.start()
        from app.radar.radar_tcp_manager import radar_tcp_manager
        return {"status": "already_running", **radar_tcp_manager.get_health()}

    def stop(self) -> dict[str, Any]:
        # Listeners managed by RadarTcpListenerManager lifecycle
        self._active = False
        from app.radar.radar_tcp_manager import radar_tcp_manager
        return {"status": "stopped", **radar_tcp_manager.get_health()}

    def status(self) -> dict[str, Any]:
        from app.services.radar.db_writer import get_writer_stats
        from app.core.mode_manager import get_mode
        from app.radar.radar_tcp_manager import radar_tcp_manager

        return {
            "ingestion_active": self._active,
            "mode": get_mode(),
            "listeners": radar_tcp_manager.get_health(),
            "db_writer": get_writer_stats(),
        }


radar_ingestion = RadarIngestionService()
