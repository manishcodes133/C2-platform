"""
Multi-Sensor Fusion Engine — Backend
Combines Radar + RF + CCTV detections into unified FusedTrack objects.
Implements track lifecycle, confidence scoring, and threat assessment.
"""
import asyncio
import math
import time
from datetime import datetime, timezone
from typing import Any

from app.core.websocket_manager import manager

# ── Constants ─────────────────────────────────────────────────────────────────
BASE_LAT = 12.9716
BASE_LON = 77.5946
TRACK_TIMEOUT_SEC = 5.0   # → LOST after 5s no update
LOST_PURGE_SEC    = 30.0  # purge LOST tracks after 30s

# ── Track state machine ───────────────────────────────────────────────────────
TRACK_STATES = ("NEW", "TRACKED", "LOCKED", "JAMMED", "LOST")


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6_371_000.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _bearing_to_base(lat: float, lon: float) -> float:
    dlat = BASE_LAT - lat
    dlon = BASE_LON - lon
    return (math.degrees(math.atan2(dlon, dlat)) + 360) % 360


# ── Fusion confidence model ───────────────────────────────────────────────────
def _fuse_confidence(sources: list[str], rf_conf: float, radar_conf: float, cctv_conf: float) -> float:
    """
    Multi-sensor confidence fusion:
    RF + Radar + CCTV → 95%+
    RF + Radar        → 80-90%
    RF only           → 40-65%
    """
    base = 0.0
    if "rf" in sources:     base += rf_conf * 0.35
    if "radar" in sources:  base += radar_conf * 0.40
    if "cctv" in sources:   base += cctv_conf * 0.25

    # Sensor count bonus
    n = len(sources)
    if n >= 3: base = min(0.99, base + 0.15)
    elif n == 2: base = min(0.95, base + 0.08)

    return round(max(0.10, min(0.99, base)), 3)


def _threat_score(
    confidence: float,
    speed_ms: float,
    dist_m: float,
    heading_to_base: float,
    freq_type: str,
    hop_count: int,
    burst: bool,
) -> dict[str, Any]:
    """
    Threat scoring engine — returns score 0-100 and level.
    Factors: confidence, speed, proximity, approach vector, RF behavior.
    """
    score = 0.0

    # Confidence factor (0-35)
    score += confidence * 35

    # Proximity factor (0-25) — closer = more dangerous
    if dist_m < 500:    score += 25
    elif dist_m < 1000: score += 18
    elif dist_m < 3000: score += 10
    elif dist_m < 8000: score += 4

    # Approach vector (0-15) — heading towards base
    angle_diff = abs(heading_to_base - 180)  # 0 = directly approaching
    if angle_diff < 30:   score += 15
    elif angle_diff < 60: score += 8
    elif angle_diff < 90: score += 3

    # Speed factor (0-10)
    if speed_ms > 20:   score += 10
    elif speed_ms > 10: score += 6
    elif speed_ms > 5:  score += 3

    # RF behavior (0-10)
    if freq_type in ("5.8GHz", "900MHz"): score += 6
    if hop_count > 3:  score += 4
    if burst:          score += 3

    score = min(100.0, score)
    if score >= 80:   level = "CRITICAL"
    elif score >= 60: level = "HIGH"
    elif score >= 35: level = "MEDIUM"
    else:             level = "LOW"

    return {"score": round(score, 1), "level": level}


# ── In-memory track store ─────────────────────────────────────────────────────
class FusedTrack:
    __slots__ = (
        "track_id", "lat", "lon", "altitude", "speed", "heading",
        "frequency", "signal_dbm", "doa", "confidence",
        "sources", "state", "threat_score", "threat_level",
        "signal_type", "hop_count", "burst",
        "first_seen", "last_updated", "last_seen_ts",
        "path", "jammer_active",
    )

    def __init__(self, track_id: str, lat: float, lon: float, **kw: Any):
        self.track_id     = track_id
        self.lat          = lat
        self.lon          = lon
        self.altitude     = kw.get("altitude", 0.0)
        self.speed        = kw.get("speed", 0.0)
        self.heading      = kw.get("heading", 0.0)
        self.frequency    = kw.get("frequency", "2.4GHz")
        self.signal_dbm   = kw.get("signal_dbm", -80.0)
        self.doa          = kw.get("doa", 0.0)
        self.confidence   = kw.get("confidence", 0.5)
        self.sources      = kw.get("sources", ["rf"])
        self.state        = "NEW"
        self.threat_score = 0.0
        self.threat_level = "LOW"
        self.signal_type  = kw.get("signal_type", "UNKNOWN")
        self.hop_count    = kw.get("hop_count", 0)
        self.burst        = kw.get("burst", False)
        self.first_seen   = datetime.now(timezone.utc).isoformat()
        self.last_updated = self.first_seen
        self.last_seen_ts = time.monotonic()
        self.path: list[tuple[float, float]] = [(lat, lon)]
        self.jammer_active = False

    def update(self, **kw: Any) -> None:
        for k, v in kw.items():
            if hasattr(self, k):
                setattr(self, k, v)
        self.last_updated = datetime.now(timezone.utc).isoformat()
        self.last_seen_ts = time.monotonic()
        self.path = self.path[-30:] + [(self.lat, self.lon)]

        # State machine
        if self.state == "NEW":
            self.state = "TRACKED"
        if self.jammer_active:
            self.state = "JAMMED"

        # Recompute threat
        dist_m = _haversine_m(self.lat, self.lon, BASE_LAT, BASE_LON)
        bearing = _bearing_to_base(self.lat, self.lon)
        t = _threat_score(
            self.confidence, self.speed, dist_m, bearing,
            self.frequency, self.hop_count, self.burst,
        )
        self.threat_score = t["score"]
        self.threat_level = t["level"]

    def to_dict(self) -> dict[str, Any]:
        dist_m = _haversine_m(self.lat, self.lon, BASE_LAT, BASE_LON)
        return {
            "type":         "fusion_track",
            "track_id":     self.track_id,
            "lat":          round(self.lat, 6),
            "lon":          round(self.lon, 6),
            "altitude":     round(self.altitude, 1),
            "speed":        round(self.speed, 1),
            "heading":      round(self.heading, 1),
            "frequency":    self.frequency,
            "signal_dbm":   round(self.signal_dbm, 1),
            "doa":          round(self.doa, 1),
            "confidence":   self.confidence,
            "sources":      self.sources,
            "state":        self.state,
            "threat_score": self.threat_score,
            "threat_level": self.threat_level,
            "signal_type":  self.signal_type,
            "hop_count":    self.hop_count,
            "burst":        self.burst,
            "distance_m":   round(dist_m, 0),
            "first_seen":   self.first_seen,
            "last_updated": self.last_updated,
            "path":         self.path[-10:],
        }

    def is_stale(self) -> bool:
        return (time.monotonic() - self.last_seen_ts) > TRACK_TIMEOUT_SEC

    def is_purgeable(self) -> bool:
        return self.state == "LOST" and (time.monotonic() - self.last_seen_ts) > LOST_PURGE_SEC


class FusionEngine:
    """
    Central fusion engine — maintains active_tracks dict.
    Ingests detections from RF, Radar, CCTV channels.
    Broadcasts fused state over WebSocket.
    """

    def __init__(self) -> None:
        self._tracks: dict[str, FusedTrack] = {}
        self._jammed_freqs: set[str] = set()
        self._lock = asyncio.Lock()

    # ── Ingestion ─────────────────────────────────────────────────────────────

    async def ingest_radar(self, det: dict[str, Any]) -> None:
        """Process a radar detection."""
        tid = det.get("id", "")
        if not tid:
            return
        async with self._lock:
            if tid in self._tracks:
                t = self._tracks[tid]
                t.update(
                    lat=det.get("lat", t.lat),
                    lon=det.get("lon", t.lon),
                    altitude=det.get("altitude", t.altitude),
                    speed=det.get("speed", t.speed),
                    heading=det.get("heading", t.heading),
                    # 🔥 Pass through simulator/radar fields so DOA, freq, signal are preserved
                    doa=det.get("doa", t.doa),
                    frequency=det.get("frequency", t.frequency),
                    signal_dbm=det.get("signal_dbm", t.signal_dbm),
                    hop_count=det.get("hop_count", t.hop_count),
                    burst=det.get("burst", t.burst),
                )
                if "radar" not in t.sources:
                    t.sources = list(set(t.sources + ["radar"]))
                t.confidence = _fuse_confidence(
                    t.sources,
                    t.confidence if "rf" in t.sources else 0.5,
                    det.get("confidence", 0.7),
                    t.confidence if "cctv" in t.sources else 0.0,
                )
            else:
                self._tracks[tid] = FusedTrack(
                    tid,
                    det.get("lat", BASE_LAT),
                    det.get("lon", BASE_LON),
                    altitude=det.get("altitude", 0.0),
                    speed=det.get("speed", 0.0),
                    heading=det.get("heading", 0.0),
                    confidence=det.get("confidence", 0.7),
                    sources=["radar"],
                    signal_type=det.get("drone_type", "DRONE"),
                    # 🔥 Preserve all simulator fields on first creation
                    doa=det.get("doa", 0.0),
                    frequency=det.get("frequency", "2.4GHz"),
                    signal_dbm=det.get("signal_dbm", -80.0),
                    hop_count=det.get("hop_count", 0),
                    burst=det.get("burst", False),
                )

    async def ingest_rf(self, det: dict[str, Any]) -> None:
        """Process an RF detection."""
        tid = det.get("id") or det.get("track_id") or ("RF_" + str(det.get("frequency", "UNK")).replace(".", "_"))
        async with self._lock:
            if tid in self._tracks:
                t = self._tracks[tid]
                t.update(
                    frequency=det.get("frequency", t.frequency),
                    signal_dbm=det.get("power_dbm", t.signal_dbm),
                    doa=det.get("doa", t.doa),
                    signal_type=det.get("signal_type", t.signal_type),
                    hop_count=det.get("hop_count", t.hop_count),
                    burst=det.get("burst", t.burst),
                )
                if "rf" not in t.sources:
                    t.sources = list(set(t.sources + ["rf"]))
                t.confidence = _fuse_confidence(
                    t.sources,
                    det.get("confidence", 0.6),
                    t.confidence if "radar" in t.sources else 0.0,
                    t.confidence if "cctv" in t.sources else 0.0,
                )
            else:
                self._tracks[tid] = FusedTrack(
                    tid,
                    det.get("lat", BASE_LAT),
                    det.get("lon", BASE_LON),
                    frequency=det.get("frequency", "2.4GHz"),
                    signal_dbm=det.get("power_dbm", -80.0),
                    doa=det.get("doa", 0.0),
                    confidence=det.get("confidence", 0.5),
                    sources=["rf"],
                    signal_type=det.get("signal_type", "UNKNOWN"),
                    hop_count=det.get("hop_count", 0),
                    burst=det.get("burst", False),
                )
            # Apply jammer suppression
            t2 = self._tracks[tid]
            if t2.frequency in self._jammed_freqs:
                t2.jammer_active = True
                t2.signal_dbm -= 20
                t2.confidence = max(0.05, t2.confidence - 0.3)

    async def ingest_cctv(self, det: dict[str, Any]) -> None:
        """Process a CCTV/AI detection — correlate by proximity."""
        async with self._lock:
            tid = det.get("track_id") or det.get("id")
            if tid and tid in self._tracks:
                t = self._tracks[tid]
                if "cctv" not in t.sources:
                    t.sources = list(set(t.sources + ["cctv"]))
                t.confidence = _fuse_confidence(
                    t.sources,
                    t.confidence if "rf" in t.sources else 0.0,
                    t.confidence if "radar" in t.sources else 0.0,
                    det.get("confidence", 0.7),
                )
                t.update()

    # ── Jammer control ────────────────────────────────────────────────────────

    async def activate_jammer(self, freq: str) -> None:
        async with self._lock:
            self._jammed_freqs.add(freq)
            for t in self._tracks.values():
                if t.frequency == freq or freq == "ALL BANDS":
                    t.jammer_active = True
                    t.state = "JAMMED"
                    t.signal_dbm -= 20
                    t.confidence = max(0.05, t.confidence - 0.3)

    async def deactivate_jammer(self, freq: str) -> None:
        async with self._lock:
            self._jammed_freqs.discard(freq)
            if freq == "ALL BANDS":
                self._jammed_freqs.clear()
            for t in self._tracks.values():
                if t.jammer_active and (t.frequency == freq or freq == "ALL BANDS"):
                    t.jammer_active = False
                    if t.state == "JAMMED":
                        t.state = "TRACKED"

    async def lock_track(self, track_id: str) -> None:
        async with self._lock:
            if track_id in self._tracks:
                self._tracks[track_id].state = "LOCKED"

    async def clear_all(self) -> int:
        """🔥 HARD CLEAR — remove all tracks (called on mode switch)."""
        async with self._lock:
            count = len(self._tracks)
            self._tracks.clear()
            self._jammed_freqs.clear()
            return count

    # ── Lifecycle tick ────────────────────────────────────────────────────────

    async def tick(self) -> list[dict[str, Any]]:
        """Called every second — marks stale tracks LOST, purges old ones, returns snapshot."""
        async with self._lock:
            for t in list(self._tracks.values()):
                if t.is_purgeable():
                    del self._tracks[t.track_id]
                elif t.is_stale() and t.state not in ("LOST", "JAMMED"):
                    t.state = "LOST"
            return [t.to_dict() for t in self._tracks.values()]

    def snapshot(self) -> list[dict[str, Any]]:
        return [t.to_dict() for t in self._tracks.values()]

    def get_threat_summary(self) -> dict[str, Any]:
        tracks = list(self._tracks.values())
        active = [t for t in tracks if t.state not in ("LOST",)]
        if not active:
            return {"level": "LOW", "score": 0, "active_tracks": 0}
        max_score = max(t.threat_score for t in active)
        level = "CRITICAL" if max_score >= 80 else "HIGH" if max_score >= 60 else "MEDIUM" if max_score >= 35 else "LOW"
        return {
            "level": level,
            "score": round(max_score, 1),
            "active_tracks": len(active),
            "confirmed_drones": sum(1 for t in active if t.signal_type == "DRONE" and t.confidence > 0.7),
            "jammed": sum(1 for t in active if t.state == "JAMMED"),
        }


# ── Singleton ─────────────────────────────────────────────────────────────────
fusion_engine = FusionEngine()


async def fusion_broadcast_loop() -> None:
    """Background task — broadcasts fused state every 500ms."""
    from app.core.channel_manager import channel_manager
    from app.core.redis_pubsub import publish_fusion
    from app.core.mode_manager import mode_manager
    
    while True:
        try:
            tracks = await fusion_engine.tick()
            threat = fusion_engine.get_threat_summary()
            
            # 🔥 GET CURRENT MODE - ONLY BROADCAST IF MODE ALLOWS DATA
            current_mode = mode_manager.get_mode()
            
            # 🔥 STRICT MODE FILTERING
            # DEMO mode: Don't broadcast (UI generates its own data)
            # LIVE mode: Only broadcast if tracks exist (hardware connected)
            # SIMULATOR mode: Only broadcast if tracks exist (simulator connected)
            
            if current_mode == "DEMO":
                # Don't broadcast in DEMO mode - UI handles its own data
                await asyncio.sleep(0.5)
                continue
            
            # 🔥 ADD SOURCE TAG TO PAYLOAD
            payload = {
                "type":   "fusion_state",
                "tracks": tracks,
                "threat": threat,
                "ts":     datetime.now(timezone.utc).isoformat(),
                "source": current_mode.lower(),  # 🔥 Tag with current mode
                "mode":   current_mode,
            }

            # 🔥 Update multi-radar state (group tracks by radar_id)
            try:
                from app.routers.anti_drone_router import update_multi_radar_state
                radar_buckets: dict[str, list] = {}
                for t in tracks:
                    rid = t.get("radar_id") or t.get("radar_id_tag") or "RADAR_1"
                    radar_buckets.setdefault(rid, []).append(t)
                for rid, bucket in radar_buckets.items():
                    update_multi_radar_state(rid, bucket)
            except Exception:
                pass

            # Broadcast (frontend will filter by source)
            await manager.broadcast(payload)
            await channel_manager.broadcast(payload, "fusion")
            asyncio.create_task(publish_fusion(payload))
            
        except Exception as exc:
            print(f"[FUSION] broadcast error: {exc}")
        await asyncio.sleep(0.5)
