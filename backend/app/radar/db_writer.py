"""Backward-compatible re-exports — canonical implementation in app.services.radar."""
from app.services.radar.db_writer import (  # noqa: F401
    buffer_track,
    buffer_event,
    db_writer_loop,
    get_writer_stats,
    stop_writer,
)

def buffer_raw_simulator_track(raw: dict) -> None:
    """Legacy alias — buffers validated track for PostgreSQL."""
    from app.services.radar.db_writer import buffer_simulator_track
    buffer_simulator_track(raw)
