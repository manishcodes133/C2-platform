"""
System Health Monitor — Real-time metrics + alerting
Tracks:
  - Ingestion rate (msgs/sec)
  - Processing latency (ms)
  - Active track count
  - Packet loss rate
  - Queue depth
  - Error rate

Alerts triggered for:
  - Radar offline (no data >5s)
  - High packet loss (>5%)
  - High latency (>300ms)
  - Queue overflow (>80% full)
  - Processing errors (>10/min)

Background task runs every 2s, publishes metrics to Redis + WebSocket.
"""
from __future__ import annotations

import asyncio
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

from app.core.channel_manager import channel_manager
from app.core.redis_pubsub import publish_system_alert
from app.logging_config import logger
from app.radar.event_engine import event_queue_stats
from app.radar.processor import get_processor_stats
from app.radar.queue import queue_stats
from app.radar.state_manager import track_state_manager
from app.radar.tcp_server import get_server_health
from app.services.fusion_service import fusion_engine

# ── Configuration ─────────────────────────────────────────────────────────────
MONITOR_INTERVAL_SEC = 2.0
RADAR_OFFLINE_THRESHOLD_SEC = 5.0
PACKET_LOSS_THRESHOLD = 0.05   # 5%
LATENCY_THRESHOLD_MS = 300.0
QUEUE_FULL_THRESHOLD = 0.80    # 80%
ERROR_RATE_THRESHOLD = 10      # errors per minute

# ── Metrics history (for rate calculations) ───────────────────────────────────
_metrics_history: deque[dict[str, Any]] = deque(maxlen=30)  # last 60s @ 2s interval
_last_alert: dict[str, float] = {}   # alert_key → last_triggered_ts (for dedup)
_running = False


# ── Alert deduplication ───────────────────────────────────────────────────────

def _should_alert(alert_key: str, cooldown_sec: float = 60.0) -> bool:
    """Returns True if this alert hasn't fired within cooldown_sec."""
    last = _last_alert.get(alert_key, 0)
    now  = time.monotonic()
    if now - last > cooldown_sec:
        _last_alert[alert_key] = now
        return True
    return False


# ── Alert triggers ────────────────────────────────────────────────────────────

async def _check_alerts(metrics: dict[str, Any]) -> None:
    """Evaluate alert conditions and publish system alerts."""
    # ── Radar offline ─────────────────────────────────────────────────────────
    tcp_health = metrics.get("tcp_server", {})
    last_rx_s  = tcp_health.get("queue", {}).get("last_enqueue_s")
    if last_rx_s is not None and last_rx_s > RADAR_OFFLINE_THRESHOLD_SEC:
        if _should_alert("radar_offline", cooldown_sec=30):
            await publish_system_alert(
                f"RADAR OFFLINE — no data for {last_rx_s:.1f}s",
                severity="CRITICAL",
            )
            await channel_manager.broadcast({
                "type":     "system_alert",
                "severity": "CRITICAL",
                "message":  f"Radar TCP server offline — no data for {last_rx_s:.1f}s",
                "ts":       datetime.now(timezone.utc).isoformat(),
            }, "system")

    # ── High packet loss ──────────────────────────────────────────────────────
    proc_stats = metrics.get("processor", {})
    rejected   = proc_stats.get("errors", 0)
    processed  = proc_stats.get("processed", 1)
    loss_rate  = rejected / max(processed, 1)
    if loss_rate > PACKET_LOSS_THRESHOLD:
        if _should_alert("high_packet_loss", cooldown_sec=60):
            await publish_system_alert(
                f"HIGH PACKET LOSS — {loss_rate * 100:.1f}% rejected",
                severity="HIGH",
            )

    # ── High latency ──────────────────────────────────────────────────────────
    # Compute from recent metrics history
    if len(_metrics_history) >= 5:
        recent_latencies = [m.get("latency_ms", 0) for m in list(_metrics_history)[-5:]]
        avg_latency = sum(recent_latencies) / len(recent_latencies)
        if avg_latency > LATENCY_THRESHOLD_MS:
            if _should_alert("high_latency", cooldown_sec=60):
                await publish_system_alert(
                    f"HIGH LATENCY — avg {avg_latency:.0f}ms over last 10s",
                    severity="MEDIUM",
                )

    # ── Queue overflow ────────────────────────────────────────────────────────
    q_stats = metrics.get("queue", {})
    depth   = q_stats.get("depth", 0)
    max_d   = q_stats.get("max_depth", 1)
    if depth / max_d > QUEUE_FULL_THRESHOLD:
        if _should_alert("queue_overflow", cooldown_sec=30):
            await publish_system_alert(
                f"QUEUE OVERFLOW — {depth}/{max_d} ({depth / max_d * 100:.0f}%)",
                severity="HIGH",
            )

    # ── Processing errors ─────────────────────────────────────────────────────
    if len(_metrics_history) >= 30:  # 60s of data
        recent_errors = sum(m.get("processor", {}).get("errors", 0) for m in list(_metrics_history)[-30:])
        if recent_errors > ERROR_RATE_THRESHOLD:
            if _should_alert("high_error_rate", cooldown_sec=120):
                await publish_system_alert(
                    f"HIGH ERROR RATE — {recent_errors} errors in last 60s",
                    severity="HIGH",
                )


# ── Metrics collector ─────────────────────────────────────────────────────────

def _collect_metrics() -> dict[str, Any]:
    """Snapshot all system metrics."""
    tcp_health = get_server_health()
    proc_stats = get_processor_stats()
    q_stats    = queue_stats()
    ev_stats   = event_queue_stats()
    fusion_sum = fusion_engine.get_threat_summary()
    ws_stats   = channel_manager.stats()

    # Compute ingestion rate from queue stats
    enqueued = q_stats.get("enqueued_total", 0)
    last_enq = q_stats.get("last_enqueue_s")
    rate_hz  = 0.0
    if len(_metrics_history) >= 2:
        prev = _metrics_history[-1]
        dt   = 2.0  # MONITOR_INTERVAL_SEC
        rate_hz = (enqueued - prev.get("queue", {}).get("enqueued_total", 0)) / dt

    # Compute latency (time from TCP rx to processor output)
    # Approximation: queue depth / rate
    latency_ms = (q_stats.get("depth", 0) / max(rate_hz, 0.1)) * 1000 if rate_hz > 0 else 0

    return {
        "timestamp":       datetime.now(timezone.utc).isoformat(),
        "tcp_server":      tcp_health,
        "processor":       proc_stats,
        "queue":           q_stats,
        "event_queue":     ev_stats,
        "fusion":          fusion_sum,
        "ws_gateway":      ws_stats,
        "active_tracks":   track_state_manager.active_count(),
        "ingestion_rate_hz": round(rate_hz, 2),
        "latency_ms":      round(latency_ms, 1),
        "packet_loss_rate": round(
            proc_stats.get("errors", 0) / max(proc_stats.get("processed", 1), 1),
            4,
        ),
    }


# ── Main monitor loop ─────────────────────────────────────────────────────────

async def health_monitor_loop() -> None:
    """
    Background task — collects metrics every 2s, checks alert conditions,
    broadcasts to /ws/system channel.
    """
    global _running
    _running = True
    logger.info("Health monitor started")

    while _running:
        try:
            metrics = _collect_metrics()
            _metrics_history.append(metrics)

            # Check alert conditions
            await _check_alerts(metrics)

            # Broadcast to system channel
            await channel_manager.broadcast({
                "type":    "system_health",
                "metrics": metrics,
                "ts":      metrics["timestamp"],
            }, "system")

        except Exception as exc:
            logger.error("health_monitor", extra={"event": "monitor_error", "error": str(exc)})

        await asyncio.sleep(MONITOR_INTERVAL_SEC)

    logger.info("Health monitor stopped")


def stop_monitor() -> None:
    global _running
    _running = False


def get_metrics_snapshot() -> dict[str, Any]:
    """Current metrics + recent history for REST endpoint."""
    return {
        "current":  _metrics_history[-1] if _metrics_history else {},
        "history":  list(_metrics_history),
        "alerts":   {k: time.monotonic() - v for k, v in _last_alert.items()},
    }
