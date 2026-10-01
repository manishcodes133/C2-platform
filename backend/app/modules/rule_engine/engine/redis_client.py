"""Lazy async Redis client for the rule engine (cache invalidation, cooldown, dedup).

A short socket timeout means an outage degrades a single check in about a
second rather than stalling event processing — every caller treats a
``None`` return (or a caught exception on a command) as "Redis is down" and
falls back to in-process behavior rather than raising.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

logger = logging.getLogger(__name__)

_client: Any = None
_last_attempt_failed = False


async def get_redis() -> Optional[Any]:
    global _client, _last_attempt_failed
    if _client is not None:
        return _client
    try:
        import redis.asyncio as aioredis

        from app.config import settings

        url = settings.REDIS_URL or "redis://localhost:6379/0"
        client = aioredis.from_url(url, decode_responses=True, socket_timeout=1.5, socket_connect_timeout=1.5)
        await client.ping()
        _client = client
        if _last_attempt_failed:
            logger.info("rule_engine.redis.reconnected")
            _last_attempt_failed = False
        return _client
    except Exception as exc:
        if not _last_attempt_failed:
            logger.warning("rule_engine.redis.unavailable error=%s", exc)
            _last_attempt_failed = True
        return None


def reset_client() -> None:
    """Force the next get_redis() call to reconnect — call after a command
    on the cached client raises, so a stale/broken connection isn't reused.
    """
    global _client
    _client = None
