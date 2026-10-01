"""In-memory cache of enabled rules by trigger_event, invalidated cheaply
across worker processes via a Redis version counter.

Each worker keeps its own in-memory grouping and only re-queries Postgres
when the shared Redis version differs from what it last loaded. If Redis is
unavailable, invalidation can't cross processes, so each worker instead
self-expires on a short TTL (``RULE_ENGINE_CACHE_FALLBACK_TTL_SECONDS``).
"""

from __future__ import annotations

import logging
import time
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings as rule_engine_settings
from ..models.rule import Rule
from .redis_client import get_redis, reset_client

logger = logging.getLogger(__name__)

CACHE_VERSION_KEY = "rule_engine:rules_version"

_cache_by_event: dict[str, list[Rule]] = {}
_cache_initialized = False
_cached_version: Optional[int] = None
_cache_loaded_monotonic: float = 0.0


async def invalidate_cache() -> None:
    """Bump the shared version key so every worker reloads on next read.

    Called by RuleService after create/update/enable-toggle/delete. If Redis
    is down this is a no-op — a single/dev process still self-corrects via
    the TTL fallback in ``get_enabled_rules_for_event``.
    """
    redis = await get_redis()
    if redis is None:
        return
    try:
        await redis.incr(CACHE_VERSION_KEY)
    except Exception as exc:
        logger.warning("rule_engine.cache.invalidate_failed error=%s", exc)
        reset_client()


async def get_enabled_rules_for_event(db: AsyncSession, trigger_event: str) -> list[Rule]:
    global _cached_version, _cache_initialized

    should_reload = not _cache_initialized
    redis = await get_redis()

    if redis is not None:
        try:
            raw = await redis.get(CACHE_VERSION_KEY)
            remote_version = int(raw) if raw is not None else 0
            if _cached_version is None or remote_version != _cached_version:
                should_reload = True
                _cached_version = remote_version
        except Exception as exc:
            logger.warning("rule_engine.cache.version_check_failed error=%s", exc)
            reset_client()
            redis = None  # fall through to the TTL fallback below for this call

    if redis is None and time.monotonic() - _cache_loaded_monotonic > rule_engine_settings.cache_fallback_ttl_seconds:
        should_reload = True

    if should_reload:
        await _reload_cache(db)

    return list(_cache_by_event.get(trigger_event, []))


async def _reload_cache(db: AsyncSession) -> None:
    global _cache_by_event, _cache_initialized, _cache_loaded_monotonic

    result = await db.execute(select(Rule).where(Rule.enabled.is_(True)).order_by(Rule.priority.asc()))
    rules = list(result.scalars().all())

    grouped: dict[str, list[Rule]] = {}
    for rule in rules:
        grouped.setdefault(rule.trigger_event, []).append(rule)

    _cache_by_event = grouped
    _cache_initialized = True
    _cache_loaded_monotonic = time.monotonic()
    logger.info("rule_engine.cache.reloaded rule_count=%d event_types=%d", len(rules), len(grouped))
