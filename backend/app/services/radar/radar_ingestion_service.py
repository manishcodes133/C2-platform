"""
RadarIngestionService — SIMULATOR mode client-only ingestion controller.

IMPORTANT:
  - Does NOT bind TCP ports 9100–9103
  - Does NOT start multi_radar_simulator.py
  - Only connects asyncio clients to already-running external simulators
"""

from __future__ import annotations

import os
from typing import Any

from app.logging_config import logger


def _build_radar_nodes() -> list[dict[str, Any]]:
    """Resolve per-radar TCP endpoints (client connects OUT to simulators).

    Default host is 127.0.0.1 — backend and simulator both run on the host
    machine (Windows).  Override via RADAR_SIM_HOST or per-radar RADAR_N_HOST.
    """
    default_host = os.getenv("RADAR_SIM_HOST", "127.0.0.1")
    ports = {
        "RADAR_1": int(os.getenv("RADAR_1_PORT", "9100")),
        "RADAR_2": int(os.getenv("RADAR_2_PORT", "9101")),
        "RADAR_3": int(os.getenv("RADAR_3_PORT", "9102")),
        "RADAR_4": int(os.getenv("RADAR_4_PORT", "9103")),
    }
    nodes = [
        {
            "radar_id": rid,
            "host": os.getenv(f"{rid}_HOST", default_host),
            "port": port,
        }
        for rid, port in ports.items()
    ]
    for n in nodes:
        print(f"[RADAR CONFIG] {n['radar_id']} -> {n['host']}:{n['port']}")
    return nodes


class RadarIngestionService:
    """Idempotent multi-radar TCP client ingestion (connect-only)."""

    def __init__(self) -> None:
        self._active = False

    async def start(self) -> dict[str, Any]:
        from app.radar.multi_simulator_client import (
            get_multi_client_status,
            start_multi_simulator_client,
        )

        print("[SIM MODE] Activated — client ingestion only (no TCP server bind)")
        await start_multi_simulator_client(nodes=_build_radar_nodes())
        self._active = True

        status = get_multi_client_status()
        logger.info("radar_ingestion", extra={"event": "started", **status})
        return {"status": "started", "ingestion": "client_only", **status}

    async def ensure_running(self) -> dict[str, Any]:
        from app.radar.multi_simulator_client import _running, get_multi_client_status

        if not _running:
            return await self.start()
        return {"status": "already_running", **get_multi_client_status()}

    def stop(self) -> dict[str, Any]:
        from app.radar.multi_simulator_client import (
            get_multi_client_status,
            stop_multi_simulator_client,
        )

        print("[SIM MODE] Deactivated — ingestion clients stopped")
        stop_multi_simulator_client()
        self._active = False
        return {"status": "stopped", **get_multi_client_status()}

    def status(self) -> dict[str, Any]:
        from app.radar.multi_simulator_client import get_multi_client_status
        from app.services.radar.db_writer import get_writer_stats
        from app.core.mode_manager import get_mode

        return {
            "ingestion_active": self._active,
            "mode": get_mode(),
            "tcp_clients": get_multi_client_status(),
            "db_writer": get_writer_stats(),
            "note": "Ingestion is connect-only; run: python backend/tools/multi_radar_simulator.py",
        }


radar_ingestion = RadarIngestionService()
