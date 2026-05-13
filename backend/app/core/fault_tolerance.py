"""
Fault Tolerance Utilities
  - Dead Letter Queue (DLQ) for failed messages
  - Circuit Breaker for downstream services
  - Retry with exponential backoff
  - Packet loss interpolation (dead-reckoning)
"""
from __future__ import annotations

import asyncio
import math
import time
from collections import deque
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Callable, TypeVar

from app.logging_config import logger

T = TypeVar("T")

# ── Dead Letter Queue ─────────────────────────────────────────────────────────

class DeadLetterQueue:
    """
    Stores failed messages for debugging and potential replay.
    Ring buffer — max 500 entries, oldest dropped when full.
    """
    MAX_SIZE = 500

    def __init__(self) -> None:
        self._queue: deque[dict[str, Any]] = deque(maxlen=self.MAX_SIZE)

    def push(self, message: dict[str, Any], reason: str, source: str = "unknown") -> None:
        entry = {
            "message":    message,
            "reason":     reason,
            "source":     source,
            "failed_at":  datetime.now(timezone.utc).isoformat(),
        }
        self._queue.append(entry)
        logger.warning("dlq", extra={"event": "dlq_push", "reason": reason, "source": source})

    def snapshot(self, limit: int = 50) -> list[dict[str, Any]]:
        return list(self._queue)[-limit:]

    def size(self) -> int:
        return len(self._queue)

    def clear(self) -> None:
        self._queue.clear()


dlq = DeadLetterQueue()


# ── Circuit Breaker ───────────────────────────────────────────────────────────

class CircuitState(Enum):
    CLOSED   = "CLOSED"    # normal operation
    OPEN     = "OPEN"      # failing — reject calls
    HALF_OPEN = "HALF_OPEN" # testing recovery


class CircuitBreaker:
    """
    Circuit breaker for protecting downstream services.
    CLOSED → OPEN after failure_threshold failures in window_sec.
    OPEN → HALF_OPEN after recovery_sec.
    HALF_OPEN → CLOSED on success, OPEN on failure.
    """

    def __init__(
        self,
        name: str,
        failure_threshold: int = 5,
        window_sec: float = 60.0,
        recovery_sec: float = 30.0,
    ) -> None:
        self.name              = name
        self.failure_threshold = failure_threshold
        self.window_sec        = window_sec
        self.recovery_sec      = recovery_sec
        self._state            = CircuitState.CLOSED
        self._failures: deque[float] = deque()
        self._opened_at: float | None = None

    @property
    def state(self) -> CircuitState:
        if self._state == CircuitState.OPEN:
            if self._opened_at and (time.monotonic() - self._opened_at) > self.recovery_sec:
                self._state = CircuitState.HALF_OPEN
                logger.info("circuit_breaker", extra={"name": self.name, "state": "HALF_OPEN"})
        return self._state

    def record_success(self) -> None:
        if self._state == CircuitState.HALF_OPEN:
            self._state = CircuitState.CLOSED
            self._failures.clear()
            logger.info("circuit_breaker", extra={"name": self.name, "state": "CLOSED"})

    def record_failure(self) -> None:
        now = time.monotonic()
        self._failures.append(now)
        # Evict old failures outside window
        while self._failures and (now - self._failures[0]) > self.window_sec:
            self._failures.popleft()

        if len(self._failures) >= self.failure_threshold:
            if self._state != CircuitState.OPEN:
                self._state     = CircuitState.OPEN
                self._opened_at = now
                logger.warning("circuit_breaker", extra={
                    "name":     self.name,
                    "state":    "OPEN",
                    "failures": len(self._failures),
                })

    def is_open(self) -> bool:
        return self.state == CircuitState.OPEN

    def to_dict(self) -> dict[str, Any]:
        return {
            "name":     self.name,
            "state":    self.state.value,
            "failures": len(self._failures),
        }


# Singleton circuit breakers for key services
cb_redis    = CircuitBreaker("redis",    failure_threshold=3, recovery_sec=15)
cb_database = CircuitBreaker("database", failure_threshold=5, recovery_sec=30)
cb_fusion   = CircuitBreaker("fusion",   failure_threshold=5, recovery_sec=10)


# ── Retry with exponential backoff ────────────────────────────────────────────

async def retry_async(
    fn: Callable[..., Any],
    *args: Any,
    max_attempts: int = 3,
    base_delay: float = 0.5,
    max_delay: float = 8.0,
    exceptions: tuple[type[Exception], ...] = (Exception,),
    circuit_breaker: CircuitBreaker | None = None,
    **kwargs: Any,
) -> Any:
    """
    Retry an async function with exponential backoff.
    Integrates with circuit breaker if provided.
    """
    if circuit_breaker and circuit_breaker.is_open():
        raise RuntimeError(f"Circuit breaker OPEN: {circuit_breaker.name}")

    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            result = await fn(*args, **kwargs)
            if circuit_breaker:
                circuit_breaker.record_success()
            return result
        except exceptions as exc:
            last_exc = exc
            if circuit_breaker:
                circuit_breaker.record_failure()
            if attempt < max_attempts:
                delay = min(base_delay * (2 ** (attempt - 1)), max_delay)
                logger.warning("retry", extra={
                    "attempt": attempt,
                    "max":     max_attempts,
                    "delay_s": delay,
                    "error":   str(exc),
                })
                await asyncio.sleep(delay)

    raise last_exc  # type: ignore[misc]


# ── Dead-reckoning interpolation ──────────────────────────────────────────────

def interpolate_position(
    last_lat: float,
    last_lon: float,
    speed_kmh: float,
    heading_deg: float,
    delta_sec: float,
) -> tuple[float, float]:
    """
    Estimate current position using dead-reckoning when packets are lost.
    Uses great-circle approximation (accurate for short distances).

    Args:
        last_lat:   last known latitude (degrees)
        last_lon:   last known longitude (degrees)
        speed_kmh:  last known speed (km/h)
        heading_deg: last known heading (degrees, clockwise from North)
        delta_sec:  seconds since last update

    Returns:
        (estimated_lat, estimated_lon)
    """
    if delta_sec <= 0 or speed_kmh <= 0:
        return last_lat, last_lon

    # Distance in km
    dist_km = (speed_kmh / 3600.0) * delta_sec

    # Convert heading to radians (clockwise from North → math angle)
    heading_rad = math.radians(heading_deg)

    # Earth radius in km
    R = 6371.0

    lat_rad = math.radians(last_lat)
    lon_rad = math.radians(last_lon)
    d_over_R = dist_km / R

    new_lat_rad = math.asin(
        math.sin(lat_rad) * math.cos(d_over_R)
        + math.cos(lat_rad) * math.sin(d_over_R) * math.cos(heading_rad)
    )
    new_lon_rad = lon_rad + math.atan2(
        math.sin(heading_rad) * math.sin(d_over_R) * math.cos(lat_rad),
        math.cos(d_over_R) - math.sin(lat_rad) * math.sin(new_lat_rad),
    )

    return round(math.degrees(new_lat_rad), 6), round(math.degrees(new_lon_rad), 6)


# ── Packet loss detector ──────────────────────────────────────────────────────

class PacketLossDetector:
    """
    Per-track packet loss detection.
    Tracks last-seen timestamps and detects gaps above threshold.
    """

    RADAR_THRESHOLD_SEC = 2.0
    RF_THRESHOLD_SEC    = 1.0

    def __init__(self) -> None:
        self._last_seen: dict[str, float] = {}   # track_id → monotonic ts
        self._loss_count: dict[str, int]  = {}   # track_id → consecutive loss count

    def update(self, track_id: str) -> None:
        self._last_seen[track_id]  = time.monotonic()
        self._loss_count[track_id] = 0

    def check(self, track_id: str, source: str = "radar") -> bool:
        """Returns True if packet loss detected for this track."""
        last = self._last_seen.get(track_id)
        if last is None:
            return False
        threshold = self.RADAR_THRESHOLD_SEC if source == "radar" else self.RF_THRESHOLD_SEC
        gap = time.monotonic() - last
        if gap > threshold:
            self._loss_count[track_id] = self._loss_count.get(track_id, 0) + 1
            return True
        return False

    def loss_count(self, track_id: str) -> int:
        return self._loss_count.get(track_id, 0)

    def remove(self, track_id: str) -> None:
        self._last_seen.pop(track_id, None)
        self._loss_count.pop(track_id, None)

    def stats(self) -> dict[str, Any]:
        now = time.monotonic()
        return {
            "tracked":    len(self._last_seen),
            "loss_total": sum(self._loss_count.values()),
        }


packet_loss_detector = PacketLossDetector()
