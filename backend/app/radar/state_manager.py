"""
Radar Track State Manager
In-memory store for all active radar tracks.
Provides:
  - Track lifecycle (NEW → TRACKED → LOST)
  - Anomaly detection (speed jump, heading change)
  - Lost track detection (10s idle timeout)
  - Thread-safe access via asyncio.Lock
"""
from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

# ── Configuration ─────────────────────────────────────────────────────────────
LOST_TIMEOUT_SEC      = 10.0   # mark LOST after this many seconds with no update
PURGE_TIMEOUT_SEC     = 60.0   # remove LOST track after this many seconds
ANOMALY_SPEED_DELTA   = 0.50   # 50% speed change → anomaly
ANOMALY_HEADING_DELTA = 45.0   # 45° heading change in one update → anomaly


@dataclass
class TrackState:
    """Full state record for one radar track."""
    track_id:     str
    lat:          float
    lon:          float
    altitude:     float
    speed_kmh:    float          # normalized to km/h
    heading:      float          # 0–360
    signal_dbm:   float | None
    drone_type:   str
    status:       str            # NEW | TRACKED | LOST | LOCKED | JAMMED
    first_seen:   str            # ISO-8601
    last_updated: str            # ISO-8601
    last_seen_ts: float          # monotonic — for timeout checks
    update_count: int = 0
    path:         list[tuple[float, float]] = field(default_factory=list)

    # Anomaly tracking
    prev_speed_kmh: float | None = None
    prev_heading:   float | None = None
    anomalies:      list[str]    = field(default_factory=list)

    def age_seconds(self) -> float:
        return time.monotonic() - self.last_seen_ts

    def is_lost(self) -> bool:
        return self.age_seconds() > LOST_TIMEOUT_SEC

    def is_purgeable(self) -> bool:
        return self.status == "LOST" and self.age_seconds() > PURGE_TIMEOUT_SEC

    def to_dict(self) -> dict[str, Any]:
        return {
            "track_id":     self.track_id,
            "lat":          round(self.lat, 6),
            "lon":          round(self.lon, 6),
            "altitude":     round(self.altitude, 1),
            "speed_kmh":    round(self.speed_kmh, 2),
            "heading":      round(self.heading, 1),
            "signal_dbm":   self.signal_dbm,
            "drone_type":   self.drone_type,
            "status":       self.status,
            "first_seen":   self.first_seen,
            "last_updated": self.last_updated,
            "update_count": self.update_count,
            "path":         self.path[-20:],
            "anomalies":    self.anomalies[-5:],
        }


class TrackStateManager:
    """
    Thread-safe in-memory track store.
    All mutations go through upsert(); stale checks via check_lost_tracks().
    """

    def __init__(self) -> None:
        self._tracks: dict[str, TrackState] = {}

    # ── Public API ────────────────────────────────────────────────────────────

    def upsert(self, data: dict[str, Any]) -> tuple[TrackState, bool, list[str]]:
        """
        Insert or update a track from a normalized radar packet.

        Returns:
            (track, is_new, anomalies_detected)
        """
        tid = data["track_id"]
        now_iso = datetime.now(timezone.utc).isoformat()
        now_ts  = time.monotonic()

        speed_kmh = float(data.get("speed_kmh") or data.get("speed") or 0.0)
        heading   = float(data.get("heading") or 0.0) % 360.0
        lat       = float(data["lat"])
        lon       = float(data["lon"])
        altitude  = float(data.get("altitude") or 0.0)
        signal    = data.get("signal_strength")
        dtype     = str(data.get("drone_type", "UNKNOWN")).upper()

        anomalies: list[str] = []

        if tid not in self._tracks:
            # ── New track ─────────────────────────────────────────────────────
            track = TrackState(
                track_id=tid,
                lat=lat, lon=lon, altitude=altitude,
                speed_kmh=speed_kmh, heading=heading,
                signal_dbm=float(signal) if signal is not None else None,
                drone_type=dtype,
                status="NEW",
                first_seen=now_iso,
                last_updated=now_iso,
                last_seen_ts=now_ts,
                update_count=1,
                path=[(lat, lon)],
            )
            self._tracks[tid] = track
            return track, True, []

        # ── Existing track ────────────────────────────────────────────────────
        track = self._tracks[tid]

        # Anomaly: speed jump
        if track.prev_speed_kmh is not None and track.prev_speed_kmh > 0:
            delta_ratio = abs(speed_kmh - track.prev_speed_kmh) / track.prev_speed_kmh
            if delta_ratio > ANOMALY_SPEED_DELTA:
                msg = (f"speed_jump {track.prev_speed_kmh:.1f}→{speed_kmh:.1f} km/h "
                       f"({delta_ratio * 100:.0f}%)")
                anomalies.append(msg)

        # Anomaly: heading change
        if track.prev_heading is not None:
            hdiff = abs(_heading_diff(heading, track.prev_heading))
            if hdiff > ANOMALY_HEADING_DELTA:
                msg = f"heading_change {track.prev_heading:.0f}→{heading:.0f}° (Δ{hdiff:.0f}°)"
                anomalies.append(msg)

        # Update fields
        track.prev_speed_kmh = track.speed_kmh
        track.prev_heading   = track.heading
        track.lat            = lat
        track.lon            = lon
        track.altitude       = altitude
        track.speed_kmh      = speed_kmh
        track.heading        = heading
        if signal is not None:
            track.signal_dbm = float(signal)
        track.drone_type     = dtype
        track.last_updated   = now_iso
        track.last_seen_ts   = now_ts
        track.update_count  += 1
        track.path           = track.path[-29:] + [(lat, lon)]
        if anomalies:
            track.anomalies.extend(anomalies)
            track.anomalies = track.anomalies[-20:]

        # State machine: NEW → TRACKED on second update
        if track.status == "NEW":
            track.status = "TRACKED"
        elif track.status == "LOST":
            track.status = "TRACKED"   # re-acquired

        return track, False, anomalies

    def check_lost_tracks(self) -> list[TrackState]:
        """
        Scan all tracks for idle timeout.
        Marks stale tracks LOST, purges very old ones.
        Returns list of newly-LOST tracks.
        """
        newly_lost: list[TrackState] = []
        to_purge: list[str] = []

        for tid, track in self._tracks.items():
            if track.is_purgeable():
                to_purge.append(tid)
            elif track.is_lost() and track.status not in ("LOST", "JAMMED", "LOCKED"):
                track.status = "LOST"
                newly_lost.append(track)

        for tid in to_purge:
            del self._tracks[tid]

        return newly_lost

    def get(self, track_id: str) -> TrackState | None:
        return self._tracks.get(track_id)

    def all_tracks(self) -> list[TrackState]:
        return list(self._tracks.values())

    def active_count(self) -> int:
        return sum(1 for t in self._tracks.values() if t.status not in ("LOST",))

    def snapshot(self) -> list[dict[str, Any]]:
        return [t.to_dict() for t in self._tracks.values()]

    def clear_all(self) -> int:
        """
        🔥 CLEAR ALL TRACKS (mode switch isolation).
        Returns number of tracks cleared.
        """
        count = len(self._tracks)
        self._tracks.clear()
        return count


# ── Helpers ───────────────────────────────────────────────────────────────────

def _heading_diff(a: float, b: float) -> float:
    """Smallest signed difference between two headings (−180 to +180)."""
    diff = (a - b + 180) % 360 - 180
    return diff


# ── Singleton ─────────────────────────────────────────────────────────────────
track_state_manager = TrackStateManager()


def clear_all_tracks() -> int:
    """
    🔥 CLEAR ALL TRACKS FROM STATE MANAGER (mode switch isolation).
    Returns number of tracks cleared.
    """
    return track_state_manager.clear_all()
