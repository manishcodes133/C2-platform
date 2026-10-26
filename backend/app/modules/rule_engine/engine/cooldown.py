"""Cooldown + event dedup: Redis ``SET NX EX`` when available, an in-memory
per-process fallback when not.

A Redis outage must not let a flapping sensor cause an alert storm, so the
fallback is a real throttle (not a bypass).
"""

from __future__ import annotations

import logging
import time

from .redis_client import get_redis, reset_client

logger = logging.getLogger(__name__)

_COOLDOWN_PREFIX = "rule_engine:cooldown:"
_DEDUP_PREFIX = "rule_engine:dedup:"
_DEDUP_TTL_SECONDS = 300  # an identical event id seen again within 5 min is a dup
_MEMORY_STORE_SWEEP_THRESHOLD = 10_000

# In-memory fallbacks: {key: expires_at (monotonic seconds)}
_memory_cooldowns: dict[str, float] = {}
_memory_dedup: dict[str, float] = {}
_redis_degraded_logged = False


def _memory_check_and_set(store: dict[str, float], key: str, ttl_seconds: float) -> bool:
    """Returns True if the key was NOT already active (caller may proceed)."""
    now = time.monotonic()
    if len(store) > _MEMORY_STORE_SWEEP_THRESHOLD:
        for stale_key in [k for k, exp in store.items() if exp <= now]:
            store.pop(stale_key, None)

    expires_at = store.get(key)
    if expires_at is not None and expires_at > now:
        return False
    store[key] = now + ttl_seconds
    return True


def _note_redis_degraded() -> None:
    global _redis_degraded_logged
    if not _redis_degraded_logged:
        # The shared breaker (redis_client) logs the outage once; this is only detail.
        logger.debug("rule_engine.cooldown.redis_unavailable — using in-memory fallback (per-process only)")
        _redis_degraded_logged = True


def _note_redis_recovered() -> None:
    global _redis_degraded_logged
    _redis_degraded_logged = False


async def check_and_set_cooldown(key: str, ttl_seconds: int) -> bool:
    """Returns True if the caller may proceed (cooldown not active)."""
    redis = await get_redis()
    if redis is not None:
        try:
            ok = await redis.set(_COOLDOWN_PREFIX + key, "1", nx=True, ex=max(1, ttl_seconds))
            _note_redis_recovered()
            return bool(ok)
        except Exception as exc:
            logger.debug("rule_engine.cooldown.redis_command_failed key=%s error=%s", key, exc)
            reset_client()

    _note_redis_degraded()
    return _memory_check_and_set(_memory_cooldowns, key, ttl_seconds)


async def is_cooldown_active(key: str) -> bool:
    """Read-only: True while the cooldown for ``key`` is running. Unlike
    ``check_and_set_cooldown`` this never starts one, so a rule can look first
    and only claim the cooldown once it actually fires."""
    redis = await get_redis()
    if redis is not None:
        try:
            exists = await redis.exists(_COOLDOWN_PREFIX + key)
            _note_redis_recovered()
            return bool(exists)
        except Exception as exc:
            logger.debug("rule_engine.cooldown.redis_command_failed key=%s error=%s", key, exc)
            reset_client()

    _note_redis_degraded()
    expires_at = _memory_cooldowns.get(key)
    return expires_at is not None and expires_at > time.monotonic()


async def is_duplicate_event(event_id: str) -> bool:
    """Returns True if this event id has already been processed recently."""
    redis = await get_redis()
    if redis is not None:
        try:
            ok = await redis.set(_DEDUP_PREFIX + event_id, "1", nx=True, ex=_DEDUP_TTL_SECONDS)
            _note_redis_recovered()
            return not bool(ok)
        except Exception as exc:
            logger.debug("rule_engine.dedup.redis_command_failed event_id=%s error=%s", event_id, exc)
            reset_client()

    _note_redis_degraded()
    proceed = _memory_check_and_set(_memory_dedup, event_id, _DEDUP_TTL_SECONDS)
    return not proceed
