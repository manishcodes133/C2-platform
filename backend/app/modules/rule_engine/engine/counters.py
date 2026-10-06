"""Sliding-window event counters (``stats.*`` fields) and the fire-once latch.

Design: one Redis **sorted set per (event_type, scope, scope_key)**, member =
event id, score = event timestamp (epoch seconds). A single structure answers
every window (1m..24h) with ``ZCOUNT``; ``ZADD NX`` makes a replayed event id
a no-op, so replays can never double count. Memory is bounded three ways:
entries older than the longest window any rule references are trimmed on every
write, each key is capped at ``counter_max_entries`` (a busier key saturates
and undercounts), and every key carries a TTL. (Bucketed counters would be
fixed-size but need one bucket family per window, only approximate the window
edges, and cannot dedupe by event id.)

Semantics:
* The dispatcher records the event **before** evaluating rules, so the current
  event is always included in its own count.
* Scope -> event field: ``device`` = ``event.device_id``, ``building`` =
  ``event.building_id``, ``global`` = a single shared key. When the field is
  missing the counter is skipped (debug-logged) and the ``stats.*`` field is
  simply absent from the context — nothing raises.
* An event with no usable id (empty or the model default ``"test-event"``)
  cannot be deduped, so it is counted once per call under a random member.
* Redis down: a per-process in-memory store (capped keys + capped entries)
  takes over, a degradation is logged once, and nothing ever raises. When
  Redis returns, counting resumes from *Redis* state; the in-memory counts are
  not merged back, so events seen only during the outage are undercounted. With
  several workers each fallback store sees only its share of events.
"""

from __future__ import annotations

import logging
import time
import uuid
from collections import OrderedDict
from typing import Optional

from ..config import settings as rule_engine_settings
from .fields import COUNTER_WINDOWS, VMS_COUNTER_KIND_PREFIX, VMS_EVENT_TYPES, counter_field_name
from .redis_client import get_redis, reset_client

logger = logging.getLogger(__name__)

_COUNTER_PREFIX = "rule_engine:counter:"
_LATCH_PREFIX = "rule_engine:latch:"
_LATCH_TTL_SECONDS = 2 * 86400
_KEY_TTL_PADDING_SECONDS = 60
_MAX_MEMORY_LATCHES = 10_000
_UNKEYED_EVENT_IDS = frozenset({"", "test-event"})

# {key: {member: score}} — insertion/recency ordered so the oldest key is evicted first.
_memory_counters: "OrderedDict[str, dict[str, float]]" = OrderedDict()
_memory_latches: "OrderedDict[str, float]" = OrderedDict()  # {key: expires_at wall-clock}
_degraded_logged = False
_warned_missing_scope: set[tuple[str, str]] = set()
_cap_warned_at: dict[str, float] = {}
_CAP_WARN_INTERVAL_SECONDS = 60.0


def reset_state() -> None:
    """Test helper — clear all in-process state."""
    global _degraded_logged
    _memory_counters.clear()
    _memory_latches.clear()
    _degraded_logged = False
    _warned_missing_scope.clear()
    _cap_warned_at.clear()


def _warn_cap_trim(key: str, trimmed: int, cap: int) -> None:
    """Entries were dropped to honour the per-key cap, so windowed counts for
    this key undercount. Rate-limited to once a minute per key."""
    now = time.monotonic()
    if now - _cap_warned_at.get(key, -_CAP_WARN_INTERVAL_SECONDS) < _CAP_WARN_INTERVAL_SECONDS:
        return
    _cap_warned_at[key] = now
    logger.warning(
        "rule_engine.counters.cap_trimmed key=%s trimmed=%d cap=%d — counts for this key now undercount",
        key,
        trimmed,
        cap,
    )


# ── Redis availability ───────────────────────────────────────────────────────


async def _redis():
    """The Redis client, or None while the shared breaker (redis_client) is
    open or Redis is unreachable."""
    client = await get_redis()
    if client is None:
        _mark_degraded("unavailable")
    return client


def _mark_degraded(reason: str) -> None:
    # The shared breaker (redis_client) logs the outage once at WARNING; this
    # module only notes it at debug level, once per outage.
    global _degraded_logged
    if not _degraded_logged:
        logger.debug("rule_engine.counters.redis_%s — using per-process in-memory fallback", reason)
        _degraded_logged = True


def _mark_ok() -> None:
    global _degraded_logged
    if _degraded_logged:
        logger.debug("rule_engine.counters.redis_recovered — counting resumes from Redis state")
        _degraded_logged = False


# ── Keys ─────────────────────────────────────────────────────────────────────


def scope_key(event, scope: str) -> Optional[str]:
    if scope == "global":
        return "global"
    value = event.device_id if scope == "device" else event.building_id if scope == "building" else None
    return str(value) if value else None


def counter_kind(event) -> str:
    """What an event is counted under. Every event type counts under its own
    name (access.denied, alert.created, ...). A camera event counts per camera
    alert type — "vms.event:ANPR_DETECTED" — so "5 ANPR in 1 minute" works;
    an unknown camera alert type is not counted."""
    if event.type == "vms.event":
        alert_type = (event.payload or {}).get("event_type")
        if isinstance(alert_type, str) and alert_type in VMS_EVENT_TYPES:
            return VMS_COUNTER_KIND_PREFIX + alert_type
    return event.type


def _counter_key(event_type: str, scope: str, skey: str) -> str:
    return f"{_COUNTER_PREFIX}{event_type}:{scope}:{skey}"


def _member(event) -> str:
    return event.id if event.id not in _UNKEYED_EVENT_IDS else f"anon-{uuid.uuid4()}"


# ── Recording ────────────────────────────────────────────────────────────────


async def record_event(event, scope_windows: dict[str, int], kind: Optional[str] = None) -> None:
    """Count ``event`` once in each scope of ``scope_windows``
    ({scope: longest window in seconds any rule needs}) under ``kind``
    (default: its event type, see ``counter_kind``). Never raises."""
    kind = kind or event.type
    try:
        member = _member(event)
        score = event.timestamp.timestamp()
        now = time.time()
        for scope, retention in scope_windows.items():
            skey = scope_key(event, scope)
            if skey is None:
                if (kind, scope) not in _warned_missing_scope:
                    _warned_missing_scope.add((kind, scope))
                    logger.warning(
                        "rule_engine.counters.scope_field_missing event_type=%s scope=%s — counter skipped "
                        "(logged once per event type and scope)",
                        kind,
                        scope,
                    )
                continue
            await _record(_counter_key(kind, scope, skey), member, score, now, retention)
    except Exception:
        logger.exception("rule_engine.counters.record_failed event_type=%s", kind)


async def _record(key: str, member: str, score: float, now: float, retention: int) -> None:
    cap = rule_engine_settings.counter_max_entries
    redis = await _redis()
    if redis is not None:
        try:
            pipe = redis.pipeline(transaction=True)
            pipe.zadd(key, {member: score}, nx=True)
            pipe.zremrangebyscore(key, "-inf", now - retention)
            pipe.zremrangebyrank(key, 0, -(cap + 1))
            pipe.expire(key, retention + _KEY_TTL_PADDING_SECONDS)
            results = await pipe.execute()
            _mark_ok()
            trimmed = results[2] if len(results) > 2 else 0
            if isinstance(trimmed, int) and trimmed > 0:
                _warn_cap_trim(key, trimmed, cap)
            return
        except Exception as exc:
            logger.debug("rule_engine.counters.redis_command_failed key=%s error=%s", key, exc)
            reset_client()
            _mark_degraded("command_failed")
    _memory_record(key, member, score, now, retention, cap)


def _memory_record(key: str, member: str, score: float, now: float, retention: int, cap: int) -> None:
    bucket = _memory_counters.get(key)
    if bucket is None:
        bucket = _memory_counters[key] = {}
        while len(_memory_counters) > rule_engine_settings.counter_fallback_max_keys:
            _memory_counters.popitem(last=False)
    else:
        _memory_counters.move_to_end(key)
    bucket.setdefault(member, score)
    cutoff = now - retention
    for stale in [m for m, ts in bucket.items() if ts < cutoff]:
        del bucket[stale]
    if len(bucket) > cap:
        excess = len(bucket) - cap
        for m, _ in sorted(bucket.items(), key=lambda kv: kv[1])[:excess]:
            del bucket[m]
        _warn_cap_trim(key, excess, cap)


# ── Reading ──────────────────────────────────────────────────────────────────


async def get_counts(event, refs: set[tuple[str, str, str]]) -> dict[str, int]:
    """{field name under ``stats``: count} for each (event_type, scope, window)
    in ``refs``. References whose scope field is missing on ``event`` are left
    out. Never raises."""
    out: dict[str, int] = {}
    now = time.time()
    for event_type, scope, window in refs:
        try:
            skey = scope_key(event, scope)
            if skey is None:
                continue
            count = await _count(_counter_key(event_type, scope, skey), now - COUNTER_WINDOWS[window], now)
            out[counter_field_name(event_type, scope, window)] = count
        except Exception:
            logger.exception("rule_engine.counters.read_failed event_type=%s scope=%s", event_type, scope)
    return out


async def _count(key: str, since: float, now: float) -> int:
    redis = await _redis()
    if redis is not None:
        try:
            count = int(await redis.zcount(key, since, "+inf"))
            _mark_ok()
            return count
        except Exception as exc:
            logger.debug("rule_engine.counters.redis_command_failed key=%s error=%s", key, exc)
            reset_client()
            _mark_degraded("command_failed")
    bucket = _memory_counters.get(key, {})
    return sum(1 for ts in bucket.values() if ts >= since)


# ── Fire-once latch ──────────────────────────────────────────────────────────
# A counter rule fires on a crossing: matched now AND not already latched. The
# latch is set when it matches and cleared on the next evaluation that does not
# match (i.e. the count fell back below the threshold), which re-arms the rule.


def latch_key(rule_id: str, scope_id: str) -> str:
    return f"{rule_id}:{scope_id}"


async def is_latched(key: str) -> bool:
    # A latch set while Redis was down lives only in memory; honour it even
    # after Redis returns, or the same burst would fire a second time.
    expires = _memory_latches.get(key)
    if expires is not None and expires > time.time():
        return True
    redis = await _redis()
    if redis is not None:
        try:
            value = await redis.exists(_LATCH_PREFIX + key)
            _mark_ok()
            return bool(value)
        except Exception as exc:
            logger.debug("rule_engine.counters.latch_command_failed key=%s error=%s", key, exc)
            reset_client()
            _mark_degraded("command_failed")
    return False


async def set_latch(key: str) -> None:
    redis = await _redis()
    if redis is not None:
        try:
            await redis.set(_LATCH_PREFIX + key, "1", ex=_LATCH_TTL_SECONDS)
            _mark_ok()
            return
        except Exception as exc:
            logger.debug("rule_engine.counters.latch_command_failed key=%s error=%s", key, exc)
            reset_client()
            _mark_degraded("command_failed")
    _memory_latches[key] = time.time() + _LATCH_TTL_SECONDS
    _memory_latches.move_to_end(key)
    while len(_memory_latches) > _MAX_MEMORY_LATCHES:
        _memory_latches.popitem(last=False)


async def clear_latch(key: str) -> None:
    redis = await _redis()
    if redis is not None:
        try:
            await redis.delete(_LATCH_PREFIX + key)
            _mark_ok()
        except Exception as exc:
            logger.debug("rule_engine.counters.latch_command_failed key=%s error=%s", key, exc)
            reset_client()
            _mark_degraded("command_failed")
    _memory_latches.pop(key, None)
