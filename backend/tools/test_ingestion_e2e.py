#!/usr/bin/env python3
"""Quick E2E test: simulator TCP → buffer → PostgreSQL."""
from __future__ import annotations

import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ.setdefault("RADAR_SIM_HOST", "127.0.0.1")


async def main() -> None:
    from sqlalchemy import text

    from app.core.mode_manager import set_mode
    from app.database import AsyncSessionLocal
    from app.radar.multi_simulator_client import (
        get_multi_client_status,
        start_multi_simulator_client,
        stop_multi_simulator_client,
    )
    from app.services.radar.db_writer import db_writer_loop, get_writer_stats, stop_writer
    from app.services.radar.radar_repository import radar_repository

    await set_mode("SIMULATOR")
    writer_task = asyncio.create_task(db_writer_loop())
    await start_multi_simulator_client()
    await asyncio.sleep(10)

    st = get_multi_client_status()
    ws = get_writer_stats()
    print("CLIENT connected:", st.get("connected_count"), "/", st.get("radar_count"))
    for rid, s in (st.get("radars") or {}).items():
        print(
            f"  {rid}: connected={s.get('connected')} recv={s.get('packets_received')} "
            f"buffered={s.get('packets_buffered')} val_err={s.get('validation_errors')}"
        )
    print("WRITER", ws)

    async with AsyncSessionLocal() as session:
        total = (await session.execute(text("SELECT COUNT(*) FROM radar_tracks"))).scalar()
        by = await session.execute(
            text("SELECT COALESCE(radar_id, 'UNKNOWN'), COUNT(*) FROM radar_tracks GROUP BY 1")
        )
        rows = dict(by.fetchall())

    print("DB total:", total, "per_radar:", rows)
    buckets = await radar_repository.fetch_multi_radar_buckets()
    print("WS buckets:", {k: len(v) for k, v in buckets.items()})

    stop_multi_simulator_client()
    stop_writer()
    writer_task.cancel()
    try:
        await writer_task
    except asyncio.CancelledError:
        pass

    if not total:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
