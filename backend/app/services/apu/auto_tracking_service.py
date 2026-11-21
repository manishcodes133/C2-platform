
from __future__ import annotations

import asyncio
import logging
import os
from typing import Any
import time

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.apu.controller import APURefusal
from app.services.apu.manager import get_apu_manager
from app.services.apu.tracker_registry import (
    get_apu_tracker,
    list_apu_trackers,
)
from app.services.apu.df_tracker import (
    configured_default_range_m,
    extract_reading_geometry,
)
from app.services.apu.location_service import (
    get_apu_location,
    get_df_circle_range_m,
)
from app.utils.bearing import calculate_apu_doa

logger = logging.getLogger(__name__)

TARGET_TIMEOUT_SECONDS = 5
MONITOR_INTERVAL_SECONDS = 1
HOME_TIMEOUT_SECONDS = 120

# A drive alarm (for example "Abnormal motor operation") is first cleared with the
# drive's alarm-reset command; this keeps AUTO from resetting on every DF packet.
ALARM_RESET_INTERVAL_S = 5.0
_last_alarm_reset: dict[str, float] = {}


def _ignore_drive_alarm() -> bool:
    """APU_AUTO_IGNORE_DRIVE_ALARM=1: still hand AUTO targets to an APU whose drive
    alarm will not clear. The drive may then refuse the move itself; the refusal is
    logged by the tracker."""
    return os.getenv("APU_AUTO_IGNORE_DRIVE_ALARM", "").strip().lower() in ("1", "true", "yes")


# One target should be assigned to only one APU.
# One APU should track only one target at a time.
_assignments: dict[str, str] = {}
_assignment_lock = asyncio.Lock()


def _target_key(reading: dict[str, Any]) -> str:
    target_id = str(reading.get("target_id") or "").strip()
    system_id = str(reading.get("system_id") or "").strip()
    return f"{system_id}:{target_id}"


def _status_dict(status: Any) -> dict:
    if isinstance(status, dict):
        return status

    if hasattr(status, "model_dump"):
        return status.model_dump()

    if hasattr(status, "dict"):
        return status.dict()

    return {}


async def _clear_drive_alarm(apu_id: str) -> dict | None:
    """Send the drive's alarm reset and return the fresh status, or None when it was
    skipped (reset recently) or could not be sent."""
    now = time.monotonic()
    if now - _last_alarm_reset.get(apu_id, 0.0) < ALARM_RESET_INTERVAL_S:
        return None
    _last_alarm_reset[apu_id] = now

    try:
        manager = await asyncio.to_thread(get_apu_manager)
        controller = await asyncio.to_thread(manager.get_controller_for_apu, apu_id)
        await asyncio.to_thread(controller.reset_alarm)
        await asyncio.sleep(0.3)
        fresh = _status_dict(await asyncio.to_thread(manager.status, apu_id))
        logger.warning(
            "[APU AUTO] APU %s drive alarm reset sent; alarm %s",
            apu_id,
            "still active" if fresh.get("fault") else "cleared",
        )
        return fresh
    except Exception as exc:  # noqa: BLE001
        logger.warning("[APU AUTO] APU %s alarm reset failed: %s", apu_id, exc)
        return None


async def _unavailable_reason(apu_id: str) -> str | None:
    """Why this APU cannot take an AUTO target, or None when it can.

    An APU is available only if its mode is AUTO and it is connected, homed, idle
    and fault-free.
    """
    tracker = get_apu_tracker(apu_id)

    if tracker.operating_mode != "AUTO":
        return "mode is MANUAL (click AUTO after every backend restart)"

    if getattr(tracker, "auto_suspended", False):
        return "stopped by the operator (switch to MANUAL and back to AUTO to resume)"

    if tracker.enabled:
        return "already tracking a target"

    try:
        manager = await asyncio.to_thread(get_apu_manager)

        status = await asyncio.to_thread(
            manager.status,
            apu_id,
        )

        status = _status_dict(status)

        # A latched drive alarm blocks motion until it is reset. Try the drive's own
        # alarm reset (rate limited) before giving up on this APU.
        alarm_note = None
        if (
            status.get("connected") is True
            and status.get("busy") is False
            and status.get("fault") is True
        ):
            alarm_note = ", ".join(status.get("alarms") or []) or "unknown"
            fresh = await _clear_drive_alarm(apu_id)
            if fresh is not None:
                status = fresh

        fault_ok = status.get("fault") is False or (
            alarm_note is not None and _ignore_drive_alarm()
        )

        checks = (
            (status.get("connected") is True, "not connected"),
            (status.get("homed") is True, "not homed (press HOME first)"),
            (status.get("busy") is False, "busy"),
            (
                fault_ok,
                f"drive alarm: {alarm_note or ', '.join(status.get('alarms') or []) or 'unknown'}"
                " (reset did not clear it)",
            ),
            (status.get("comm_ok", True) is True, "communication lost"),
        )

        for ok, reason in checks:
            if not ok:
                return reason

        return None

    except APURefusal as exc:
        return str(exc)

    except Exception as exc:
        logger.exception(
            "[APU AUTO] Could not check availability: %s",
            apu_id,
        )
        return f"status check failed: {exc}"


async def _is_apu_available(apu_id: str) -> bool:
    return await _unavailable_reason(apu_id) is None


async def _get_nearest_available_apu(
    db: AsyncSession,
    df_lat: float,
    df_lon: float,
) -> tuple[str | None, list[str]]:
    """
    Find the nearest available APU to the DF station.

    Uses the PostGIS geography column for distance calculation.
    """

    result = await db.execute(
        text("""
            SELECT id
            FROM public.assets
            WHERE UPPER(type) = 'APU'
              AND location IS NOT NULL
            ORDER BY ST_Distance(
                location,
                ST_SetSRID(
                    ST_MakePoint(:lon, :lat),
                    4326
                )::geography
            )
        """),
        {
            "lat": df_lat,
            "lon": df_lon,
        },
    )

    apu_rows = result.fetchall()

    skipped: list[str] = []

    for row in apu_rows:
        apu_id = str(row.id)
        reason = await _unavailable_reason(apu_id)

        if reason is None:
            return apu_id, skipped

        skipped.append(f"{apu_id[:8]}: {reason}")

    if not apu_rows:
        skipped.append("no APU asset with a saved location")

    return None, skipped


async def _resolve_auto_range(reading: dict[str, Any]) -> float | None:
    """How far away to assume the target is: the same order as a manual track.

    The range in the reading, then the DF asset's Circle Range (Admin > Assets),
    then the optional APU_DF_DEFAULT_RANGE_M setting. Never guessed: returns None
    when none of them exists.
    """
    range_m = extract_reading_geometry(reading).get("range_m")
    if range_m:
        return float(range_m)

    range_m = await get_df_circle_range_m(reading.get("system_id"))
    if range_m:
        return float(range_m)

    return configured_default_range_m()


async def _apu_range_factor(apu_id: str) -> float:
    """The APU's Factor (Admin > Assets): multiplies the DF range. 1.0 when unset."""
    from app.database import AsyncSessionLocal

    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                text("SELECT apu_range_factor FROM public.assets WHERE id = CAST(:id AS uuid)"),
                {"id": str(apu_id)},
            )
            value = result.scalar()
        return float(value) if value and float(value) > 0 else 1.0
    except Exception:
        logger.exception("[APU AUTO] Could not read range factor for APU %s", apu_id)
        return 1.0


async def handle_new_target(
    reading: dict[str, Any],
    db: AsyncSession,
) -> dict[str, Any] | None:
    """
    Called once when the RF pipeline confirms a new target.

    Selects the nearest available APU and starts automatic tracking.
    """

    target_id = reading.get("target_id")
    system_id = reading.get("system_id")

    if not target_id or not system_id:
        return None

    target_key = _target_key(reading)

    df_lat = reading.get("latitude")
    df_lon = reading.get("longitude")
    df_doa = reading.get("doa")

    if df_lat is None or df_lon is None or df_doa is None:
        logger.warning(
            "[APU AUTO] Missing DF coordinates/DOA for target=%s",
            target_id,
        )
        return None

    async with _assignment_lock:

        # Prevent assigning the same target more than once, but only while that
        # assignment is still live. A manual stop or a MANUAL/AUTO switch leaves a
        # stale entry behind, which used to block the target from ever being
        # picked up again.
        assigned_apu = _assignments.get(target_key)
        if assigned_apu is not None:
            assigned_tracker = get_apu_tracker(assigned_apu)
            with assigned_tracker._lock:
                still_live = (
                    (
                        assigned_tracker.enabled
                        and assigned_tracker.tracking_mode == "AUTO"
                        and str(assigned_tracker.target_id) == str(target_id)
                    )
                    or assigned_tracker.home_requested
                )

            if still_live:
                return None

            _assignments.pop(target_key, None)

        # Find the nearest available APU.
        apu_id, skipped = await _get_nearest_available_apu(
            db,
            float(df_lat),
            float(df_lon),
        )

        if apu_id is None:
            logger.warning(
                "[APU AUTO] No available APU for target=%s (%s)",
                target_id,
                "; ".join(skipped) or "no APU checked",
            )
            return None

        # Retrieve the APU's configured location.
        apu_lat, apu_lon = await get_apu_location(apu_id)

        if None in (apu_lat, apu_lon):
            logger.warning(
                "[APU AUTO] APU location missing: %s",
                apu_id,
            )
            return None

        range_m = await _resolve_auto_range(reading)

        if range_m is None:
            logger.warning(
                "[APU AUTO] No range for target=%s: the reading carries none and "
                "the DF asset has no Circle Range. Set it in Admin > Assets.",
                target_id,
            )
            return None

        range_m *= await _apu_range_factor(apu_id)

        # Calculate the bearing from APU towards the target direction.
        apu_doa = calculate_apu_doa(
            df_lat=float(df_lat),
            df_lon=float(df_lon),
            apu_lat=float(apu_lat),
            apu_lon=float(apu_lon),
            df_doa=float(df_doa),
            range_m=range_m,
        )

        tracker = get_apu_tracker(apu_id)

        try:
            await asyncio.to_thread(
                tracker.start,
                target_id=str(target_id),
                system_id=str(system_id),
                doa=apu_doa,
                tracking_mode="AUTO",
            )

            _assignments[target_key] = apu_id

            logger.info(
                "[APU AUTO] Started target=%s system=%s apu=%s bearing=%.2f",
                target_id,
                system_id,
                apu_id,
                apu_doa,
            )

            return {
                "target_id": str(target_id),
                "system_id": str(system_id),
                "apu_id": apu_id,
                "bearing": apu_doa,
                "tracking_mode": "AUTO",
            }

        except Exception:
            logger.exception(
                "[APU AUTO] Failed to start target=%s on APU=%s",
                target_id,
                apu_id,
            )
            return None


async def handle_target_reading(
    reading: dict[str, Any],
) -> None:
    """
    Called for subsequent readings.

    Calculates the APU-relative bearing and steers the assigned APU.
    """

    target_id = reading.get("target_id")
    system_id = reading.get("system_id")

    if not target_id or not system_id:
        return

    target_key = _target_key(reading)

    apu_id = _assignments.get(target_key)

    if not apu_id:
        return

    df_lat = reading.get("latitude")
    df_lon = reading.get("longitude")
    df_doa = reading.get("doa")

    if df_lat is None or df_lon is None or df_doa is None:
        return

    try:
        apu_lat, apu_lon = await get_apu_location(apu_id)

        if None in (apu_lat, apu_lon):
            return

        range_m = await _resolve_auto_range(reading)

        if range_m is None:
            return

        range_m *= await _apu_range_factor(apu_id)

        apu_doa = calculate_apu_doa(
            df_lat=float(df_lat),
            df_lon=float(df_lon),
            apu_lat=float(apu_lat),
            apu_lon=float(apu_lon),
            df_doa=float(df_doa),
            range_m=range_m,
        )

        tracker = get_apu_tracker(apu_id)

        await asyncio.to_thread(
            tracker.steer,
            apu_doa,
        )

    except Exception:
        logger.exception(
            "[APU AUTO] Failed to steer target=%s apu=%s",
            target_id,
            apu_id,
        )


def suspend_auto_for_apu(apu_id: str) -> list[str]:
    """Operator pressed Stop in AUTO: pause AUTO for every APU and free all assignments.

    Pausing only the stopped APU would let AUTO hand the same target to another APU on the
    next reading, so the operator's Stop would appear to do nothing. Returns the ids of the
    APUs that were tracking automatically and still need their drive halted.
    """
    from app.services.apu.tracker_registry import list_apu_trackers

    tracking: list[str] = []
    trackers = dict(list_apu_trackers())
    trackers.setdefault(str(apu_id), get_apu_tracker(apu_id))
    for other_id, tracker in trackers.items():
        if tracker.operating_mode == "AUTO":
            tracker.auto_suspended = True
            if tracker.enabled and str(other_id) != str(apu_id):
                tracking.append(str(other_id))
    _assignments.clear()
    return tracking


def get_auto_assignments() -> dict[str, str]:
    """Return a snapshot of current in-memory assignments."""
    return dict(_assignments)


async def return_apu_home(apu_id: str) -> bool:
    """
    Stop the APU's current movement, command physical homing,
    and wait until the controller confirms the home position.
    """

    manager = await asyncio.to_thread(get_apu_manager)

    try:
        controller = await asyncio.to_thread(
            manager.get_controller_for_apu,
            apu_id,
        )

        # Stop any movement before initiating homing.
        status = await asyncio.to_thread(controller.get_status)

        if not isinstance(status, dict):
            status = {}

        if status.get("busy") or status.get("moving"):
            await asyncio.to_thread(controller.stop)

            stop_deadline = time.monotonic() + 15

            while time.monotonic() < stop_deadline:
                status = await asyncio.to_thread(controller.get_status)

                if not status.get("busy") and not status.get("moving"):
                    break

                await asyncio.sleep(0.25)
            else:
                raise RuntimeError(
                    f"APU {apu_id} did not stop before homing"
                )

        # Home is an asynchronous controller operation.
        await asyncio.to_thread(manager.home, apu_id)

        deadline = time.monotonic() + HOME_TIMEOUT_SECONDS

        while time.monotonic() < deadline:
            status = await asyncio.to_thread(controller.get_status)

            if not isinstance(status, dict):
                status = {}

            if status.get("fault") or status.get("comm_ok") is False:
                raise RuntimeError(
                    f"APU {apu_id} reported a fault or communication failure"
                )

            # Require actual controller confirmation.
            if (
                status.get("homed") is True
                and status.get("busy") is False
                and status.get("state") == "IDLE"
            ):
                logger.info(
                    "[APU AUTO] APU %s successfully returned home",
                    apu_id,
                )
                return True

            await asyncio.sleep(0.5)

        raise TimeoutError(
            f"APU {apu_id} did not confirm home within "
            f"{HOME_TIMEOUT_SECONDS} seconds"
        )

    except Exception:
        logger.exception(
            "[APU AUTO] Failed to return APU %s home",
            apu_id,
        )
        return False


async def monitor_auto_tracking() -> None:
    """
    Background monitor:
    If an AUTO target has no matching DF reading for five seconds,
    stop tracking and return the assigned APU home.
    """

    logger.info("[APU AUTO] Target timeout monitor started")

    while True:
        try:
            trackers = list_apu_trackers()

            for apu_id, tracker in trackers.items():

                with tracker._lock:
                    enabled = tracker.enabled
                    mode = tracker.tracking_mode
                    last_seen = tracker.last_seen_at
                    home_requested = tracker.home_requested

                if not enabled or mode != "AUTO":
                    continue

                if last_seen is None:
                    continue

                elapsed = time.monotonic() - last_seen

                if elapsed < TARGET_TIMEOUT_SECONDS:
                    continue

                # Prevent multiple home commands for the same APU.
                with tracker._lock:
                    if not tracker.enabled or tracker.home_requested:
                        continue

                    tracker.home_requested = True
                    tracker.enabled = False

                logger.warning(
                    "[APU AUTO] Target timeout: apu=%s target=%s "
                    "last_seen_seconds=%.1f. Returning home.",
                    apu_id,
                    tracker.target_id,
                    elapsed,
                )

                # Do not block the monitor for other APUs.
                asyncio.create_task(
                    _complete_auto_return_home(
                        apu_id=apu_id,
                        tracker=tracker,
                    )
                )

        except asyncio.CancelledError:
            logger.info("[APU AUTO] Timeout monitor stopped")
            raise

        except Exception:
            logger.exception("[APU AUTO] Error in timeout monitor")

        await asyncio.sleep(MONITOR_INTERVAL_SECONDS)


async def _complete_auto_return_home(
    apu_id: str,
    tracker,
) -> None:
    """
    Complete homing and release the APU assignment only after
    successful home confirmation.
    """

    target_key = (
        f"{tracker.system_id}:{tracker.target_id}"
    )

    success = await return_apu_home(apu_id)

    if success:
        async with _assignment_lock:
            if _assignments.get(target_key) == apu_id:
                _assignments.pop(target_key, None)

        with tracker._lock:
            tracker.target_id = None
            tracker.system_id = None
            tracker.last_seen_at = None
            tracker.home_requested = False
            tracker.last_error = None

        logger.info(
            "[APU AUTO] APU %s is available again after homing",
            apu_id,
        )

    else:
        with tracker._lock:
            tracker.last_error = "Automatic return-to-home failed"

        # Keep home_requested=True and retain the assignment.
        # Do not mark this APU available after a failed home.
        logger.error(
            "[APU AUTO] APU %s remains unavailable because homing failed",
            apu_id,
        )
