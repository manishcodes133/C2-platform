"""Non-blocking event ingestion: ``handle_event()`` enqueues; a background
worker drains the queue and evaluates rules.

Every failure mode here is swallowed — a broken rule, a full queue, a down
Redis, or an internal bug must never be allowed to slow down or crash the
MQTT/FaceChk ingestion loops that call ``handle_event()``. That contract is
enforced at three layers: ``handle_event`` itself never raises and never
blocks (bounded queue, ``put_nowait``; when it is full the new event is
dropped); the worker loop wraps each event in try/except; and
``evaluate_rule``/``evaluate_rules_for_event`` already isolate
failures per rule.
"""

from __future__ import annotations

import asyncio
import logging
import random
import time
import uuid
from typing import Optional

from ..config import settings as rule_engine_settings
from ..models.rule_execution_log import RuleExecutionLog
import json

from .cache import get_counter_needs, get_enabled_rules_for_event
from .cooldown import check_and_set_cooldown, is_cooldown_active, is_duplicate_event
from .counters import clear_latch, counter_kind, is_latched, latch_key, record_event, scope_key, set_latch
from .events import Event
from .fields import parse_counter_refs
from .walker import RuleRunResult, evaluate_rule

logger = logging.getLogger(__name__)

_queue: Optional[asyncio.Queue] = None
_dropped_count = 0


def _get_queue() -> asyncio.Queue:
    global _queue
    if _queue is None:
        _queue = asyncio.Queue(maxsize=rule_engine_settings.queue_max_size)
    return _queue


async def handle_event(event: Event) -> None:
    """Enqueue an event for background rule evaluation.

    Never blocks (queue.put_nowait) and never raises — the kill switch
    (RULE_ENGINE_ENABLED) makes this a no-op when off, and a full queue
    drops the *new* event (drop-new, not drop-oldest: an already-queued
    event has already displaced ingestion's attention once, so re-ordering
    the queue on every overflow would cost more than it saves) with a
    counted, rate-limited warning.
    """
    if not rule_engine_settings.enabled:
        return

    global _dropped_count
    try:
        _get_queue().put_nowait(event)
    except asyncio.QueueFull:
        _dropped_count += 1
        if _dropped_count == 1 or _dropped_count % 50 == 0:
            logger.warning(
                "rule_engine.dispatcher.queue_full dropped_total=%d event_type=%s",
                _dropped_count,
                event.type,
            )
    except Exception:
        logger.exception("rule_engine.dispatcher.enqueue_failed event_type=%s", event.type)


def get_dropped_count() -> int:
    return _dropped_count


async def worker_loop(stop_event: asyncio.Event) -> None:
    """Drains the queue until ``stop_event`` is set, then returns — used by
    ``runtime.py`` for a clean, bounded shutdown.
    """
    queue = _get_queue()
    logger.info("rule_engine.dispatcher.worker_started")

    while not stop_event.is_set():
        try:
            event = await asyncio.wait_for(queue.get(), timeout=1.0)
        except asyncio.TimeoutError:
            continue
        except asyncio.CancelledError:
            break

        try:
            await _process_event(event)
        except Exception:
            logger.exception("rule_engine.dispatcher.process_failed event_type=%s", event.type)
        finally:
            queue.task_done()

    logger.info("rule_engine.dispatcher.worker_stopped")


async def drain_queue(timeout_seconds: float = 5.0) -> None:
    """Best-effort: process whatever is already queued before shutdown."""
    queue = _get_queue()
    deadline = time.monotonic() + timeout_seconds
    while not queue.empty() and time.monotonic() < deadline:
        try:
            event = queue.get_nowait()
        except asyncio.QueueEmpty:
            break
        try:
            await _process_event(event)
        except Exception:
            logger.exception("rule_engine.dispatcher.drain_process_failed event_type=%s", event.type)
        finally:
            queue.task_done()


async def _process_event(event: Event) -> None:
    from app.database import AsyncSessionLocal

    # Loop protection: an event tagged by a rule
    # action beyond MAX_DEPTH is dropped before it can retrigger anything.
    if event.depth > rule_engine_settings.max_depth:
        logger.warning(
            "rule_engine.dispatcher.loop_protection_dropped event_id=%s event_type=%s depth=%d max_depth=%d",
            event.id,
            event.type,
            event.depth,
            rule_engine_settings.max_depth,
        )
        return

    if await is_duplicate_event(event.id):
        logger.debug("rule_engine.dispatcher.duplicate_event_skipped event_id=%s", event.id)
        return

    async with AsyncSessionLocal() as db:
        rules = await get_enabled_rules_for_event(db, event.type)

        # Count this event BEFORE evaluating rules, so it is included in its
        # own windowed count — and count it even when no rule matches (or no
        # rule triggers on this type), or "3 in 5 minutes" could never reach 3.
        kind = counter_kind(event)
        needs = get_counter_needs().get(kind)
        if needs:
            await record_event(event, needs, kind)

        if not rules:
            return

        for rule in rules:
            try:
                refs = parse_counter_refs(json.dumps(rule.graph))
            except Exception:
                refs = set()
            if refs:
                await _process_counter_rule(db, rule, event, refs)
                continue

            if rule.cooldown_seconds:
                await _process_cooldown_rule(db, rule, event)
                continue

            result = await evaluate_rule(db, rule, event, dry_run=False)
            await _persist_log(db, event, result)


async def _process_cooldown_rule(db, rule, event: Event) -> None:
    """Ordinary rule with a cooldown: only an event that really fires the rule
    (an action node is reached) starts the cooldown — an event that fails the
    conditions must not silence a later one that matches.

    Look first (cheap, read-only), dry-run to see whether an action would be
    reached, and only then claim the cooldown with one atomic SET NX; losing
    that race (a concurrent match claimed it) skips the run exactly as an
    active cooldown does.
    """
    cooldown_scope = event.device_id or event.building_id or "global"
    cooldown_key = f"{rule.id}:{cooldown_scope}"

    if await is_cooldown_active(cooldown_key):
        logger.debug("rule_engine.dispatcher.cooldown_active rule_id=%s key=%s", rule.id, cooldown_key)
        return

    probe = await evaluate_rule(db, rule, event, dry_run=True)
    if probe.error is not None or not probe.matched:
        await _persist_log(db, event, probe)
        return

    if not await check_and_set_cooldown(cooldown_key, rule.cooldown_seconds):
        logger.debug("rule_engine.dispatcher.cooldown_active rule_id=%s key=%s", rule.id, cooldown_key)
        return

    result = await evaluate_rule(db, rule, event, dry_run=False)
    await _persist_log(db, event, result)


def _counter_condition_went_false(rule, probe) -> bool:
    """True if any condition node that reads a stats counter was evaluated
    (reached, no error) and came out False in this run."""
    try:
        ids = {
            n["id"]
            for n in rule.graph.get("nodes", [])
            if n.get("type") == "condition" and parse_counter_refs(json.dumps(n.get("data")))
        }
    except Exception:
        return False
    return any(
        r.node_id in ids and r.visited and r.error is None and r.result is False for r in probe.node_results
    )


async def _process_counter_rule(db, rule, event: Event, refs: set) -> None:
    """Rules that read a stats.* counter fire once per threshold crossing.

    A dry run decides whether the rule currently matches. A match fires only if
    the rule is not latched (it already fired for this crossing); the latch
    clears only when a counter condition evaluates False — the count fell back
    below the threshold, so the rule re-arms. The latch key is per rule and per
    scope value (device id / building id / "global" for the scopes the rule
    references). The cooldown is applied only to a would-be firing (for ordinary
    rules it is consumed by every event, which would starve "N in a window"
    rules of the very events being counted). A crossing suppressed by the
    cooldown still latches: that crossing is spent and the rule does not fire
    later for the same crossing.
    """
    scopes = sorted({scope for _, scope, _ in refs})
    latch = latch_key(str(rule.id), "|".join(scope_key(event, s) or "-" for s in scopes))

    probe = await evaluate_rule(db, rule, event, dry_run=True)
    if probe.error is not None:
        await _persist_log(db, event, probe)
        return
    if not probe.matched:
        # Re-arm only when a counter condition itself went false (count fell
        # below its threshold) — not when some other node in the rule failed
        # while the count is still over the threshold.
        if _counter_condition_went_false(rule, probe):
            await clear_latch(latch)
        await _persist_log(db, event, probe)
        return
    if await is_latched(latch):
        logger.debug("rule_engine.dispatcher.latched_no_refire rule_id=%s key=%s", rule.id, latch)
        return

    await set_latch(latch)
    if rule.cooldown_seconds:
        cooldown_scope = event.device_id or event.building_id or "global"
        cooldown_key = f"{rule.id}:{cooldown_scope}"
        if not await check_and_set_cooldown(cooldown_key, rule.cooldown_seconds):
            logger.debug("rule_engine.dispatcher.cooldown_active rule_id=%s key=%s", rule.id, cooldown_key)
            return

    result = await evaluate_rule(db, rule, event, dry_run=False)
    await _persist_log(db, event, result)


async def _persist_log(db, event: Event, result: RuleRunResult) -> None:
    """Always logs matches and errors; samples non-matches at
    RULE_ENGINE_LOG_SAMPLE_RATE (default 0 — never).
    """
    should_log = result.matched or result.error is not None
    if not should_log:
        if rule_engine_settings.log_sample_rate <= 0:
            return
        if random.random() > rule_engine_settings.log_sample_rate:
            return

    try:
        log_row = RuleExecutionLog(
            rule_id=uuid.UUID(result.rule_id),
            rule_version=result.rule_version,
            event_type=event.type,
            event_ref=event.id,
            matched=result.matched,
            path_taken=result.path_taken,
            actions_run=[a.model_dump(mode="json") for a in result.actions_run],
            error=result.error,
            duration_ms=result.duration_ms,
        )
        db.add(log_row)
        await db.commit()
    except Exception:
        logger.exception("rule_engine.dispatcher.log_persist_failed rule_id=%s", result.rule_id)
        try:
            await db.rollback()
        except Exception:
            pass
