"""
Pipeline debug counters — last N events per stage for /debug/* endpoints.
"""
from __future__ import annotations

from collections import deque
from typing import Any

_MAX = 50

_tcp_raw: deque[dict[str, Any]] = deque(maxlen=_MAX)
_parser_log: deque[dict[str, Any]] = deque(maxlen=_MAX)
_validation_log: deque[dict[str, Any]] = deque(maxlen=_MAX)
_buffer_log: deque[dict[str, Any]] = deque(maxlen=_MAX)
_db_errors: deque[dict[str, Any]] = deque(maxlen=_MAX)

_counters = {
    "tcp_frames": 0,
    "parsed_tracks": 0,
    "validation_ok": 0,
    "validation_fail": 0,
    "queue_ok": 0,
    "queue_blocked": 0,
    "buffer_adds": 0,
}


def inc(key: str, n: int = 1) -> None:
    _counters[key] = _counters.get(key, 0) + n


def log_tcp(radar_id: str, nbytes: int, preview: str) -> None:
    _tcp_raw.append({"radar_id": radar_id, "bytes": nbytes, "preview": preview[:500]})
    inc("tcp_frames")


def log_parsed(radar_id: str, count: int, sample: dict[str, Any] | None) -> None:
    _parser_log.append({"radar_id": radar_id, "tracks_received": count, "sample": sample})
    inc("parsed_tracks", count)


def log_validation(
    radar_id: str,
    before: int,
    after: int,
    ok: bool,
    error: str | None = None,
    track_id: str | None = None,
) -> None:
    _validation_log.append({
        "radar_id": radar_id,
        "before_filter": before,
        "after_filter": after,
        "ok": ok,
        "error": error,
        "track_id": track_id,
    })
    if ok:
        inc("validation_ok")
    else:
        inc("validation_fail")


def log_buffer(radar_id: str, track_id: str) -> None:
    _buffer_log.append({"radar_id": radar_id, "track_id": track_id})
    inc("buffer_adds")


def log_db_error(exc: Exception, context: str) -> None:
    _db_errors.append({"context": context, "error": str(exc), "type": type(exc).__name__})


def snapshot() -> dict[str, Any]:
    return {
        "counters": dict(_counters),
        "tcp_recent": list(_tcp_raw)[-10:],
        "parser_recent": list(_parser_log)[-10:],
        "validation_recent": list(_validation_log)[-10:],
        "buffer_recent": list(_buffer_log)[-10:],
        "db_errors_recent": list(_db_errors)[-10:],
    }
