"""Lazy async Redis client for the rule engine (cache invalidation, cooldown,
dedup, counters) with one shared circuit breaker.

After any failure — a connect that fails, or a command that raised and made the
caller call ``reset_client()`` — the breaker opens for ``BACKOFF_SECONDS``:
``get_redis()`` returns ``None`` immediately (no network wait) so every caller
uses its in-memory fallback. When the backoff expires the next call retries
once; success closes the breaker, failure reopens it. Short socket timeouts
bound that single retry to a few hundred milliseconds, so an outage costs at
most one such wait per backoff window across *all* callers, never one per event.

The degradation is logged once per outage and the recovery once.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Optional

logger = logging.getLogger(__name__)

BACKOFF_SECONDS = 5.0
CONNECT_TIMEOUT_SECONDS = 0.3
SOCKET_TIMEOUT_SECONDS = 0.3

_client: Any = None
_open_until = 0.0  # monotonic time before which Redis is not retried
_degraded = False  # inside an outage (logged once)


def _trip(reason: str) -> None:
    global _open_until, _degraded
    _open_until = time.monotonic() + BACKOFF_SECONDS
    if not _degraded:
        logger.warning(
            "rule_engine.redis.unavailable reason=%s — using in-memory fallbacks (per-process: windowed counts and cooldowns may undercount), retrying in %.0fs",
            reason,
            BACKOFF_SECONDS,
        )
        _degraded = True


async def get_redis() -> Optional[Any]:
    global _client, _degraded
    if _client is not None:
        return _client
    if time.monotonic() < _open_until:
        return None  # breaker open: skip Redis entirely
    try:
        import redis.asyncio as aioredis

        from app.config import settings

        url = settings.REDIS_URL or "redis://localhost:6379/0"
        client = aioredis.from_url(
            url,
            decode_responses=True,
            socket_timeout=SOCKET_TIMEOUT_SECONDS,
            socket_connect_timeout=CONNECT_TIMEOUT_SECONDS,
        )
        await asyncio.wait_for(client.ping(), timeout=CONNECT_TIMEOUT_SECONDS + SOCKET_TIMEOUT_SECONDS)
        _client = client
        if _degraded:
            logger.info("rule_engine.redis.reconnected")
            _degraded = False
        return _client
    except Exception as exc:
        _trip(str(exc) or type(exc).__name__)
        return None


def reset_client() -> None:
    """Call after a command on the cached client raised: drop the client and
    open the breaker so the next calls use the fallbacks until the backoff ends.
    """
    global _client
    _client = None
    _trip("command_failed")


def reset_breaker() -> None:
    """Test helper — forget all breaker state."""
    global _client, _open_until, _degraded
    _client = None
    _open_until = 0.0
    _degraded = False
