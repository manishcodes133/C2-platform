"""
Redis PubSub Message Broker
Bridges the internal processing pipeline → Redis channels → WebSocket gateway.

Redis channels (topics):
  c2:radar:tracks   → radar track updates (high frequency, ~10Hz)
  c2:radar:events   → radar events (NEW_TRACK, LOST_TRACK, ANOMALY, CRITICAL)
  c2:rf:signals     → RF detection updates
  c2:fusion:state   → fused multi-sensor state
  c2:system:alerts  → system-level alerts

Architecture:
  Producers (radar processor, fusion engine, RF service)
    → redis.publish(channel, json)
  Consumer (this module)
    → redis.subscribe → channel_manager.broadcast(ws_channel)

Channel mapping (Redis → WebSocket):
  c2:radar:tracks  → "tracks"
  c2:radar:events  → "events"
  c2:rf:signals    → "rf"
  c2:fusion:state  → "fusion"
  c2:system:alerts → "system"
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any
from redis.exceptions import TimeoutError as RedisTimeoutError

logger = logging.getLogger(__name__)

# Redis → WebSocket channel mapping
REDIS_TO_WS: dict[str, str] = {
    "c2:radar:tracks":  "tracks",
    "c2:radar:events":  "events",
    "c2:rf:signals":    "rf",
    "c2:fusion:state":  "fusion",
    "c2:system:alerts": "system",
    "c2:vms:catalog":   "vms_catalog",
}

_redis_client: Any = None
_running = False


async def _get_redis() -> Any:
    """Lazy-init async Redis client."""
    global _redis_client
    if _redis_client is not None:
        return _redis_client
    try:
        import redis.asyncio as aioredis
        from app.config import settings
        url = settings.REDIS_URL or "redis://localhost:6379/0"
        # No socket_timeout: it also applies to the subscriber's blocking read,
        # so an idle channel would time out and trigger a delayed reconnect.
        _redis_client = aioredis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=5,
            socket_keepalive=True,
            health_check_interval=30,
        )
        await _redis_client.ping()
        logger.info("Redis PubSub connected")
    except Exception as exc:
        logger.warning("Redis unavailable — PubSub disabled: %s", exc)
        _redis_client = None
    return _redis_client


# ── Publisher ─────────────────────────────────────────────────────────────────

async def publish(redis_channel: str, payload: dict[str, Any]) -> bool:
    """
    Publish a message to a Redis channel.
    Returns True on success, False if Redis is unavailable.
    """
    r = await _get_redis()
    if r is None:
        return False
    try:
        payload.setdefault("ts", datetime.now(timezone.utc).isoformat())
        await r.publish(redis_channel, json.dumps(payload))
        return True
    except Exception as exc:
        logger.debug("Redis publish failed: %s", exc)
        return False


async def publish_track(track: dict[str, Any]) -> None:
    await publish("c2:radar:tracks", {"type": "track", **track})


async def publish_event(event: dict[str, Any]) -> None:
    await publish("c2:radar:events", {"type": "event", **event})


async def publish_rf(signal: dict[str, Any]) -> None:
    await publish("c2:rf:signals", {"type": "rf", **signal})


async def publish_fusion(state: dict[str, Any]) -> None:
    await publish("c2:fusion:state", {"type": "fusion", **state})


async def publish_system_alert(message: str, severity: str = "INFO") -> None:
    await publish("c2:system:alerts", {
        "type":     "system_alert",
        "message":  message,
        "severity": severity,
    })


async def publish_vms_catalog(provider: str, cameras: list[dict[str, Any]]) -> bool:
    """
    Publish the VMS provider catalog to Redis.
    Called after each sync to keep the catalog fresh.
    
    Also stores the catalog in a Redis key for direct retrieval (not just pub/sub).
    
    Args:
        provider: Provider name (e.g. "i2v", "milestone")
        cameras: List of camera dictionaries from the provider
    
    Returns:
        True on success, False if Redis unavailable
    """
    r = await _get_redis()
    if r is None:
        return False
    
    try:
        payload = {
            "type":     "vms_catalog",
            "provider": provider,
            "count":    len(cameras),
            "cameras":  cameras,
            "ts":       datetime.now(timezone.utc).isoformat(),
        }
        
        # Publish to channel for real-time subscribers (WebSocket)
        await r.publish("c2:vms:catalog", json.dumps(payload))
        
        # Also store in a key for direct retrieval (hybrid read)
        # Key expires in 24 hours to avoid stale data
        catalog_key = f"c2:vms:catalog:{provider}"
        await r.setex(catalog_key, 86400, json.dumps(payload))
        
        logger.debug("VMS catalog stored in Redis: provider=%s count=%d", provider, len(cameras))
        return True
    except Exception as exc:
        logger.debug("Redis catalog publish/store failed: %s", exc)
        return False


# ── Consumer loop ─────────────────────────────────────────────────────────────

async def redis_consumer_loop() -> None:
    """
    Background task — subscribes to all Redis channels and
    forwards messages to the WebSocket channel_manager.
    Auto-reconnects on Redis failure.

    NOTE: Redis is OPTIONAL for the radar pipeline.
    If Redis is unavailable, the radar pipeline continues to work via
    direct PostgreSQL → WebSocket path. This loop simply retries silently.
    """
    global _running, _redis_client
    _running = True

    from app.core.channel_manager import channel_manager

    logger.info("Redis consumer loop starting")

    while _running:
        r = await _get_redis()
        if r is None:
            # Redis not available — radar pipeline works without it (DB-backed WS)
            await asyncio.sleep(10)
            continue

        try:
            pubsub = r.pubsub()
            await pubsub.subscribe(*REDIS_TO_WS.keys())
            logger.info("Redis subscribed to: %s", list(REDIS_TO_WS.keys()))

            while _running:
                try:
                    message = await pubsub.get_message(
                        ignore_subscribe_messages=True,
                        timeout=1.0,
                    )
                except (TimeoutError, asyncio.TimeoutError, RedisTimeoutError):
                    continue

                if not _running:
                    break
                if message is None:
                    await asyncio.sleep(0.01)
                    continue

                redis_ch = message.get("channel")
                ws_ch    = REDIS_TO_WS.get(redis_ch)
                if not ws_ch:
                    continue

                try:
                    data = json.loads(message["data"])
                    await channel_manager.broadcast(data, ws_ch)
                except json.JSONDecodeError as exc:
                    logger.debug("Redis message JSON error: %s", exc)
                except Exception as exc:
                    logger.warning("Redis consumer dispatch error: %s", exc)

        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.warning("Redis consumer error — reconnecting in 1s: %s", exc)
            global _redis_client
            _redis_client = None   # force reconnect
            await asyncio.sleep(1)

    logger.info("Redis consumer loop stopped")


def stop_consumer() -> None:
    global _running
    _running = False
