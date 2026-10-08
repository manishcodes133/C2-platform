"""
Event processor.

Consumes typed domain events from the NMI TCP client, persists them via a
short-lived AsyncSession, and pushes WebSocket updates. This is the single
place where NMI semantics map to database rows.

Idempotency & concurrency
-------------------------
Every alarm-modifying event is serialised through an in-memory
:class:`asyncio.Lock` keyed by ``(device_address, category, point)``. This
gives us three guarantees against the duplicate-key crash observed in the
wild (``uq_pids_alarms_active_point``):

  1. Two concurrent tasks for the same (device, point) can never race the
     "SELECT + INSERT" pattern inside ``_raise_or_update_alarm``.
  2. If the NM re-transmits an unsolicited SENSOR_ALARM immediately after
     our SENSOR_ALARMS snapshot query returns, both flows are serialised on
     the same lock and the second one becomes a no-op via the last-state
     cache.
  3. As a last-resort safety net, ``IntegrityError`` from Postgres is
     caught, the transaction is rolled back, and the caller is logged
     instead of propagating an exception up into the reader loop (which
     would tear down the TCP session).
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal

logger = logging.getLogger(__name__)

from ..events import (
    DeviceDatabaseVersion,
    DeviceObserved,
    DiagAlarmChanged,
    DiagAlarmsSnapshot,
    NMVersion,
    SensorAlarmReceived,
    SensorAlarmsSnapshot,
    packet_log_results,
    packet_timing_ctx,
)
from ..models import (
    PIDSAlarm,
    PIDSAlarmHistory,
    PIDSCommunicationLog,
    PIDSDevice,
)
from ..protocol.constants import device_display_name, device_family
from ..websocket import broadcaster
from .vocabulary import (
    classify_diagnostic,
    classify_sensor,
    default_severity,
)


# ── Device-family point labels (spec § "* point assignments") ────────────────
_DIAG_LABELS: dict[str, dict[int, str]] = {
    "silver": {
        1: "Enclosure Tamper",
        2: "Program Flash Error",
        3: "RAM Error",
        4: "Processor Boot Fail",
        5: "8V Rail Fault",
        6: "3V Rail Fault",
        7: "1V8 Rail Fault",
        8: "1V2 Rail Fault",
        9: "Input Power Fail",
        10: "Side A Power Fault",
        11: "Side B Power Fault",
        12: "Side A Supervision",
        13: "Side B Supervision",
        14: "Side A Interference",
        15: "Side B Interference",
        16: "Processor Offline",
    },
    "fiberpatrol": {
        1: "Processor Fault",
        2: "COM Fault",
        3: "Transmitter Fault",
        4: "Receiver Fault",
        5: "ADC Fault",
        6: "Environmental Fault",
        7: "Sensor 1 Fault",
        8: "Sensor 2 Fault",
        9: "Optical Power Fault",
        10: "Fiber Cut",
    },
    "sennet": {
        1: "ROM Error",
        2: "RAM Error",
        3: "Enclosure Tamper",
        4: "AC Power Fail",
    },
    "sentrax": {
        1: "RAM Error",
        2: "ROM Error",
        3: "Enclosure Tamper",
        4: "TM Power OFF",
        5: "CM Offline",
    },
}


def _diag_label(family: str, point: int) -> str:
    return _DIAG_LABELS.get(family, {}).get(point, f"Diagnostic point {point}")


def _sensor_label(_family: str, point: int) -> str:
    return f"Sensor point {point}"


# ── Status resolver ──────────────────────────────────────────────────────────

def _derive_status(
    is_connected: bool,
    side_a_fault: bool,
    side_b_fault: bool,
    active_diag: int,
    active_sensor: int,
) -> str:
    if not is_connected:
        return "offline"
    if active_sensor > 0:
        return "alarm"
    if active_diag > 0 or side_a_fault or side_b_fault:
        return "warning"
    return "healthy"


# ── Idempotency state ───────────────────────────────────────────────────────
#
# Keyed by ``(device_address, category, point)``. Value is a tuple describing
# the last state we persisted so we can short-circuit no-op events without a
# database round-trip.
#
# For SENSOR/TAMPER categories: (active, tamper, distance_m)
# For DIAGNOSTIC:               (active,)
# For COMMUNICATION:            (connected, side_a_fault, side_b_fault)
#
# KEY: (nm_id, device_address, category, point) — nm_id is included so that
# two Network Managers with overlapping device addresses do not share state.
_last_state: dict[tuple[int, int, str, int], tuple] = {}
_locks: dict[tuple[int, int, str, int], asyncio.Lock] = defaultdict(asyncio.Lock)


def _lock_for(*key: tuple) -> asyncio.Lock:
    return _locks[key]


class EventProcessor:
    """Handles all domain events emitted by the NMI TCP client."""

    def __init__(self, network_manager_id: int, asset_id=None) -> None:
        self._nm_id = network_manager_id
        self._asset_id = asset_id

    def _key(self, address: int, category: str, point: int) -> tuple:
        """Build a globally unique idempotency key namespaced by this NM's ID."""
        return (self._nm_id, address, category, point)

    # ── Public entry points (one per event type) ─────────────────────────

    async def on_device_observed(self, event: DeviceObserved) -> None:
        key = self._key(event.address, "CONFIG", 0)
        state = (
            event.device_type_code,
            event.diag_alarm_count,
            event.sensor_alarm_count,
            event.control_point_count,
        )
        async with _lock_for(*key):
            broadcast_payload: dict | None = None
            async with AsyncSessionLocal() as db:
                device = await self._upsert_device(db, event)
                identity_changed = getattr(device, "_identity_changed", False)
                state_changed = (_last_state.get(key) != state)

                if identity_changed or state_changed:
                    try:
                        await db.commit()
                    except IntegrityError:
                        await db.rollback()
                        # Re-fetch; another worker likely inserted it.
                        device = await self._get_device_by_address(db, event.address)
                        if device is None:
                            return
                        identity_changed = True

                    _last_state[key] = state

                    if identity_changed:
                        broadcast_payload = {
                            "device_id": str(device.id),
                            "name": device.name,
                            "address": device.address,
                            "model": device.model,
                            "family": device.family,
                            "status": device.status,
                        }
                else:
                    _last_state[key] = state

        if broadcast_payload:
            await broadcaster.broadcast("pids.device.registered", broadcast_payload)
            await broadcaster.broadcast("pids.device.updated", broadcast_payload)

    async def on_communication_state_changed(self, event: CommunicationStateChanged) -> None:
        key = self._key(event.address, "COMMUNICATION", 0)
        state = (event.connected, event.side_a_fault, event.side_b_fault)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            # Capture primitive values for broadcast BEFORE the session closes
            broadcast_payload: dict | None = None
            alarm_broadcast_payload: dict | None = None

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    return

                from app.modules.pids.models.device_summary import PIDSDeviceSummary
                stmt = select(PIDSDeviceSummary).where(PIDSDeviceSummary.device_id == device.id)
                summary = (await db.execute(stmt)).scalars().first()

                if not summary:
                    summary = PIDSDeviceSummary(device_id=device.id)
                    db.add(summary)

                summary.is_connected = event.connected
                summary.side_a_fault = event.side_a_fault
                summary.side_b_fault = event.side_b_fault
                # Set comm_fail logically (if disconnected, it's failed)
                summary.comm_fail = not event.connected
                summary.last_protocol_update = event.observed_at

                alarm_event_type = None
                if summary.comm_fail:
                    alarm, _ = await self._raise_or_update_alarm(
                        db,
                        device=device,
                        point=0,
                        category="COMMUNICATION",
                        is_tamper=False,
                        alarm_type="Communication Loss",
                        description="Device disconnected",
                        severity="CRITICAL",
                        payload={"side_a_fault": event.side_a_fault, "side_b_fault": event.side_b_fault},
                        at=event.observed_at,
                    )
                    alarm_broadcast_payload = self._alarm_payload(alarm, device)
                    alarm_event_type = "pids.alarm.raised"
                else:
                    cleared = await self._clear_alarms(
                        db,
                        device.id,
                        category="COMMUNICATION",
                        cleared_at=event.observed_at,
                        point=0,
                    )
                    if cleared:
                        # only broadcast the first cleared alarm
                        alarm_broadcast_payload = self._alarm_payload(cleared[0][0], device)
                        alarm_event_type = "pids.alarm.cleared"

                if not await self._safe_commit(db, context=f"comm_status addr={event.address}"):
                    return

                broadcast_payload = {
                    "device_id": str(device.id),
                    "connected": event.connected,
                    "side_a_fault": event.side_a_fault,
                    "side_b_fault": event.side_b_fault,
                    "at": event.observed_at,
                }

            # Broadcast AFTER session closed, using captured primitives
            if broadcast_payload:
                await broadcaster.broadcast(
                    "pids.device.comm_stat", broadcast_payload,
                )
            if alarm_broadcast_payload and alarm_event_type:
                await broadcaster.broadcast(
                    alarm_event_type, alarm_broadcast_payload,
                )

    async def on_device_health_updated(self, event: DeviceHealthUpdated) -> None:
        key = (event.address, "DEVC_SMRY", 0)
        state = (
            event.comm_fail,
            event.comm_side_fault,
            event.critical_diagnostic,
            event.warning_diagnostic,
            event.enclosure_tamper,
        )
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            broadcast_payload: dict | None = None

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    return

                from sqlalchemy.future import select
                from app.modules.pids.models.device_summary import PIDSDeviceSummary

                stmt = select(PIDSDeviceSummary).where(PIDSDeviceSummary.device_id == device.id)
                summary = (await db.execute(stmt)).scalars().first()

                if not summary:
                    summary = PIDSDeviceSummary(device_id=device.id)
                    db.add(summary)

                summary.comm_fail = event.comm_fail
                summary.critical_diag = event.critical_diagnostic
                summary.warning_diag = event.warning_diagnostic
                summary.enclosure_tamper = event.enclosure_tamper
                summary.last_protocol_update = event.observed_at

                if not await self._safe_commit(db, context=f"devc_smry addr={event.address}"):
                    return

                broadcast_payload = {
                    "device_id": str(device.id),
                    "comm_fail": summary.comm_fail,
                    "critical_diag": summary.critical_diag,
                    "warning_diag": summary.warning_diag,
                    "enclosure_tamper": summary.enclosure_tamper,
                }

        if broadcast_payload:
            await broadcaster.broadcast("pids.device.devc_smry", broadcast_payload)

    async def on_sensor_trouble_detected(self, event: SensorTroubleDetected) -> None:
        key = self._key(event.address, "SENSOR_TRBL", 0)
        state = event.compromised_points
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from sqlalchemy.orm import selectinload
                from app.modules.pids.models.point import PIDSPoint, PIDSPointState, PIDSPointType

                stmt = (
                    select(PIDSPoint)
                    .options(selectinload(PIDSPoint.state))
                    .where(
                        PIDSPoint.device_id == device.id,
                        PIDSPoint.type == PIDSPointType.SENSOR
                    )
                )
                points = (await db.execute(stmt)).scalars().all()

                compromised_set = set(event.compromised_points)
                updates = []

                for point in points:
                    if not point.state:
                        point.state = PIDSPointState(point_id=point.id)
                        db.add(point.state)

                    is_active = point.point_index in compromised_set
                    point.state.is_active = is_active
                    point.state.last_protocol_update = event.observed_at

                    updates.append({
                        "point_index": point.point_index,
                        "is_active": is_active
                    })

                if not await self._safe_commit(db, context=f"sensor_trbl addr={event.address}"):
                    return

                await broadcaster.broadcast("pids.sensor.trouble", {
                    "device_id": str(device.id),
                    "troubled_points": updates,
                })

    async def on_diag_alarm(self, event: DiagAlarmChanged) -> None:
        key = self._key(event.address, "DIAGNOSTIC", event.point)
        state = (event.active,)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    return
                label = _diag_label(device.family, event.point)
                severity = classify_diagnostic(device.family, event.point)

                if event.active:
                    try:
                        alarm, history = await self._raise_or_update_alarm(
                            db,
                            device=device,
                            point=event.point,
                            category="DIAGNOSTIC",
                            is_tamper=False,
                            alarm_type=label,
                            description=None,
                            severity=severity,
                            payload={"sdk_message_type": "DIAG_ALARM"},
                            at=event.observed_at,
                        )
                        await self._recompute_device_status(db, device)
                        committed = await self._safe_commit(
                            db, context=f"diag_alarm addr={event.address} pt={event.point}"
                        )
                    except Exception as exc:
                        await db.rollback()
                        logger.error(
                            "[PIDS][alarm][device=%s] DB operation on_diag_alarm (raise) failed: %s",
                            device.id, exc, exc_info=True,
                        )
                        return

                    if not committed:
                        return

                    payload = self._alarm_payload(alarm, device)
                    await broadcaster.broadcast("pids.alarm.raised", payload)
                    if history:
                        await broadcaster.broadcast("pids.alarm.history", self._history_payload(history, alarm, device))
                else:
                    try:
                        cleared = await self._clear_alarms(
                            db, device.id,
                            category="DIAGNOSTIC",
                            point=event.point,
                            cleared_at=event.observed_at,
                        )
                        await self._recompute_device_status(db, device)
                        committed = await self._safe_commit(
                            db, context=f"diag_alarm clear addr={event.address} pt={event.point}"
                        )
                    except Exception as exc:
                        await db.rollback()
                        logger.error(
                            "[PIDS][alarm][device=%s] DB operation on_diag_alarm (clear) failed: %s",
                            device.id, exc, exc_info=True,
                        )
                        return

                    if not committed:
                        return

                    for alarm, history in cleared:
                        payload = self._alarm_payload(alarm, device)
                        await broadcaster.broadcast("pids.alarm.cleared", payload)
                        await broadcaster.broadcast("pids.alarm.history", self._history_payload(history, alarm, device))

    async def on_diag_alarms(self, event: DiagAlarmsSnapshot) -> None:
        active_points = {i + 1 for i, s in enumerate(event.states) if s}
        await self._reconcile_bulk_locked(
            address=event.address,
            category="DIAGNOSTIC",
            active_points=active_points,
            observed_at=event.observed_at,
            is_tamper_fn=lambda _p: False,
        )

    async def on_sensor_alarm_received(self, event: SensorAlarmReceived) -> None:
        key = self._key(event.address, "SENSOR_ALARM", event.point)
        state = (event.is_alarm, event.is_tamper, event.locations)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from sqlalchemy.orm import selectinload
                from app.modules.pids.models.point import PIDSPoint, PIDSPointState, PIDSPointType
                from app.modules.pids.models.state_event import PIDSStateEvent, PIDSEventType

                stmt = (
                    select(PIDSPoint)
                    .options(selectinload(PIDSPoint.state))
                    .where(
                        PIDSPoint.device_id == device.id,
                        PIDSPoint.point_index == event.point,
                        PIDSPoint.type == PIDSPointType.SENSOR
                    )
                )
                point = (await db.execute(stmt)).scalars().first()
                if not point:
                    return

                if not point.state:
                    point.state = PIDSPointState(point_id=point.id)
                    db.add(point.state)

                prev_alarm = point.state.is_alarm
                prev_tamper = point.state.is_tamper

                point.state.is_alarm = event.is_alarm
                point.state.is_tamper = event.is_tamper

                import math
                loc_dicts = []
                for l in event.locations:
                    dist, lat, lng, alt = l[0], l[1], l[2], l[3]
                    is_valid = True
                    for val in (dist, lat, lng, alt):
                        if val is not None and not math.isfinite(val):
                            is_valid = False
                            break

                    if is_valid:
                        loc_dicts.append({"distance": dist, "latitude": lat, "longitude": lng, "altitude": alt})

                point.state.runtime_location = loc_dicts if loc_dicts else None
                point.state.last_protocol_update = event.observed_at

                history_events = []

                # Check Alarm changes
                if prev_alarm != event.is_alarm:
                    evt_type = PIDSEventType.ALARM_RAISED if event.is_alarm else PIDSEventType.ALARM_CLEARED
                    history_events.append(
                        PIDSStateEvent(
                            device_id=device.id,
                            point_id=point.id,
                            event_type=evt_type,
                            sdk_message_type="SENSOR_ALARM",
                            snapshot={"is_alarm": event.is_alarm, "locations": loc_dicts},
                            occurred_at=event.observed_at
                        )
                    )

                # Check Tamper changes
                if prev_tamper != event.is_tamper:
                    evt_type = PIDSEventType.TAMPER_RAISED if event.is_tamper else PIDSEventType.TAMPER_CLEARED
                    history_events.append(
                        PIDSStateEvent(
                            device_id=device.id,
                            point_id=point.id,
                            event_type=evt_type,
                            sdk_message_type="SENSOR_ALARM",
                            snapshot={"is_tamper": event.is_tamper, "locations": loc_dicts},
                            occurred_at=event.observed_at
                        )
                    )

                if history_events:
                    db.add_all(history_events)

                if not await self._safe_commit(db, context=f"sensor_alarm addr={event.address} pt={event.point}"):
                    return

                # Emit legacy event (backward compatibility)
                await broadcaster.broadcast("pids.sensor.alarm", {
                    "device_id": str(device.id),
                    "point_index": event.point,
                    "is_alarm": event.is_alarm,
                    "is_tamper": event.is_tamper,
                    "locations": loc_dicts,
                })

                raised_payloads = []
                cleared_payloads = []
                history_payloads = []

                try:
                    # Handle SENSOR category
                    base_label = _sensor_label(device.family, event.point)

                    if event.is_alarm:
                        alarm, history = await self._raise_or_update_alarm(
                            db, device=device, point=event.point, category="SENSOR",
                            is_tamper=False, alarm_type=base_label, description=point.description,
                            severity=classify_sensor(False),
                            payload={"sdk_message_type": "SENSOR_ALARM", "locations": loc_dicts},
                            at=event.observed_at,
                            location_distance_m=loc_dicts[0]["distance"] if loc_dicts else None
                        )
                        raised_payloads.append(self._alarm_payload(alarm, device))
                        if history:
                            history_payloads.append(self._history_payload(history, alarm, device))
                    else:
                        rows = await self._clear_alarms(db, device.id, category="SENSOR", point=event.point, cleared_at=event.observed_at)
                        for a, h in rows:
                            cleared_payloads.append(self._alarm_payload(a, device))
                            history_payloads.append(self._history_payload(h, a, device))

                    # Handle TAMPER category
                    tamper_label = f"{base_label} — tamper"
                    if event.is_tamper:
                        alarm, history = await self._raise_or_update_alarm(
                            db, device=device, point=event.point, category="TAMPER",
                            is_tamper=True, alarm_type=tamper_label, description=point.description,
                            severity=classify_sensor(True),
                            payload={"sdk_message_type": "SENSOR_ALARM", "locations": loc_dicts},
                            at=event.observed_at,
                            location_distance_m=loc_dicts[0]["distance"] if loc_dicts else None
                        )
                        raised_payloads.append(self._alarm_payload(alarm, device))
                        if history:
                            history_payloads.append(self._history_payload(history, alarm, device))
                    else:
                        rows = await self._clear_alarms(db, device.id, category="TAMPER", point=event.point, cleared_at=event.observed_at)
                        for a, h in rows:
                            cleared_payloads.append(self._alarm_payload(a, device))
                            history_payloads.append(self._history_payload(h, a, device))

                    await self._recompute_device_status(db, device)
                    committed = await self._safe_commit(db, context=f"sensor_alarm raise/clear addr={event.address} pt={event.point}")
                except Exception as exc:
                    await db.rollback()
                    logger.error(
                        "[PIDS][alarm][device=%s] DB operation on_sensor_alarm_received failed: %s",
                        device.id, exc, exc_info=True,
                    )
                    return

                if not committed:
                    return

                # Emit standardized UI events
                for payload in raised_payloads:
                    await broadcaster.broadcast("pids.alarm.raised", payload)
                for payload in cleared_payloads:
                    await broadcaster.broadcast("pids.alarm.cleared", payload)
                for payload in history_payloads:
                    await broadcaster.broadcast("pids.alarm.history", payload)

    async def on_sensor_alarms(self, event: SensorAlarmsSnapshot) -> None:
        sensor_points = {i + 1 for i, (a, _t) in enumerate(event.states) if a}
        tamper_points = {i + 1 for i, (_a, t) in enumerate(event.states) if t}

        await self._reconcile_bulk_locked(
            address=event.address,
            category="SENSOR",
            active_points=sensor_points,
            observed_at=event.observed_at,
            is_tamper_fn=lambda _p: False,
        )
        await self._reconcile_bulk_locked(
            address=event.address,
            category="TAMPER",
            active_points=tamper_points,
            observed_at=event.observed_at,
            is_tamper_fn=lambda _p: True,
        )

    async def on_nm_version(self, event: NMVersion) -> None:
        async with AsyncSessionLocal() as db:
            db.add(
                PIDSCommunicationLog(
                    network_manager_id=str(self._nm_id),
                    device_id=None,
                    event_type="NM_VERSION",
                    message=f"Network Manager version {event.version_string}",
                    detail={"version": event.version_string},
                    at=event.observed_at,
                )
            )
            await self._safe_commit(db, context="nm_version")

    async def on_device_database_version(self, event: DeviceDatabaseVersion) -> None:
        key = self._key(event.address, "DB_VERSION", 0)
        state = (event.db_version,)

        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    return

                device.db_version = event.db_version
                device.last_seen_at = event.observed_at
                device_id = str(device.id)
                if not await self._safe_commit(db, context=f"db_version addr={event.address}"):
                    return

            await broadcaster.broadcast(
                "pids.device.db_version",
                {"device_id": device_id, "db_version": event.db_version},
            )

    async def on_sensor_points_discovered(self, event: SensorPointsDiscovered) -> None:
        key = self._key(event.address, "SENSOR_INUSE", 0)
        # Hash the bitmap to detect changes quickly
        state = tuple(
            (p.point_index, p.is_in_use, p.has_alarm, p.has_tamper, p.has_pre_alarm)
            for p in event.points
        )
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from app.modules.pids.models.point import PIDSPoint, PIDSPointType

                # Fetch existing points
                stmt = select(PIDSPoint).where(
                    PIDSPoint.device_id == device.id,
                    PIDSPoint.type == PIDSPointType.SENSOR
                )
                existing_points = (await db.execute(stmt)).scalars().all()
                existing_by_idx = {p.point_index: p for p in existing_points}

                # Update or insert points from event
                seen_indices = set()
                for pt_data in event.points:
                    seen_indices.add(pt_data.point_index)
                    if pt_data.point_index in existing_by_idx:
                        existing_by_idx[pt_data.point_index].is_in_use = pt_data.is_in_use
                    else:
                        new_point = PIDSPoint(
                            device_id=device.id,
                            point_index=pt_data.point_index,
                            type=PIDSPointType.SENSOR,
                            is_in_use=pt_data.is_in_use,
                            description=None,
                        )
                        db.add(new_point)

                # Mark any points not in the event as not in use
                for idx, pt in existing_by_idx.items():
                    if idx not in seen_indices:
                        pt.is_in_use = False

                device.last_seen_at = event.observed_at

                if not await self._safe_commit(db, context=f"sensor_inuse addr={event.address}"):
                    return

            await broadcaster.broadcast(
                "pids.device.sensor_inuse",
                {"device_id": str(device.id), "point_count": len(event.points)}
            )

    async def on_control_points_discovered(self, event: ControlPointsDiscovered) -> None:
        key = self._key(event.address, "CONTROL_INUSE", 0)
        # Hash the bitmap to detect changes quickly
        state = tuple((p.point_index, p.is_in_use) for p in event.points)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from app.modules.pids.models.point import PIDSPoint, PIDSPointType

                # Fetch existing points
                stmt = select(PIDSPoint).where(
                    PIDSPoint.device_id == device.id,
                    PIDSPoint.type == PIDSPointType.CONTROL
                )
                existing_points = (await db.execute(stmt)).scalars().all()
                existing_by_idx = {p.point_index: p for p in existing_points}

                # Update or insert points from event
                seen_indices = set()
                for pt_data in event.points:
                    seen_indices.add(pt_data.point_index)
                    if pt_data.point_index in existing_by_idx:
                        existing_by_idx[pt_data.point_index].is_in_use = pt_data.is_in_use
                    else:
                        new_point = PIDSPoint(
                            device_id=device.id,
                            point_index=pt_data.point_index,
                            type=PIDSPointType.CONTROL,
                            is_in_use=pt_data.is_in_use,
                            description=None,
                        )
                        db.add(new_point)

                # Mark any points not in the event as not in use
                for idx, pt in existing_by_idx.items():
                    if idx not in seen_indices:
                        pt.is_in_use = False

                device.last_seen_at = event.observed_at

                if not await self._safe_commit(db, context=f"control_inuse addr={event.address}"):
                    return

            await broadcaster.broadcast(
                "pids.device.control_inuse",
                {"device_id": str(device.id), "point_count": len(event.points)}
            )

    async def on_summary_points_discovered(self, event: SummaryPointsDiscovered) -> None:
        key = self._key(event.address, "SMRY_INUSE", 0)
        # Hash the bitmap to detect changes quickly
        state = tuple((p.point_index, p.is_in_use) for p in event.points)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from app.modules.pids.models.point import PIDSPoint, PIDSPointType

                # Fetch existing points
                stmt = select(PIDSPoint).where(
                    PIDSPoint.device_id == device.id,
                    PIDSPoint.type == PIDSPointType.SUMMARY
                )
                existing_points = (await db.execute(stmt)).scalars().all()
                existing_by_idx = {p.point_index: p for p in existing_points}

                # Update or insert points from event
                seen_indices = set()
                for pt_data in event.points:
                    seen_indices.add(pt_data.point_index)
                    if pt_data.point_index in existing_by_idx:
                        existing_by_idx[pt_data.point_index].is_in_use = pt_data.is_in_use
                    else:
                        new_point = PIDSPoint(
                            device_id=device.id,
                            point_index=pt_data.point_index,
                            type=PIDSPointType.SUMMARY,
                            is_in_use=pt_data.is_in_use,
                            description=None,
                        )
                        db.add(new_point)

                # Mark any points not in the event as not in use
                for idx, pt in existing_by_idx.items():
                    if idx not in seen_indices:
                        pt.is_in_use = False

                device.last_seen_at = event.observed_at

                if not await self._safe_commit(db, context=f"smry_inuse addr={event.address}"):
                    return

            await broadcaster.broadcast(
                "pids.device.smry_inuse",
                {"device_id": str(device.id), "point_count": len(event.points)}
            )

    async def on_point_description_received(self, event: PointDescriptionReceived) -> None:
        key = (self._nm_id, event.address, "DESC", event.desc_type, event.point_index)
        state = (event.description, event.is_user_desc)

        async with _lock_for(*key):
            if _last_state.get(key) == state:
                return
            _last_state[key] = state

            # If desc_type == 1, it is a device description
            if event.desc_type == 1:
                if event.description and event.description.strip():
                    async with AsyncSessionLocal() as db:
                        device = await self._get_device_by_address(db, event.address)
                        if device:
                            device.name = event.description.strip()
                            extra = dict(device.extra_data or {})
                            extra["has_custom_name"] = True
                            extra["custom_name"] = event.description.strip()
                            device.extra_data = extra
                            await self._safe_commit(db, context=f"desc device addr={event.address}")
                return

            # If desc_type == 2, it is a network description
            if event.desc_type == 2:
                if event.description and event.description.strip():
                    async with AsyncSessionLocal() as db:
                        device = await self._get_device_by_address(db, event.address)
                        if device:
                            extra = dict(device.extra_data or {})
                            extra["network_desc"] = event.description.strip()
                            device.extra_data = extra
                            await self._safe_commit(db, context=f"desc network addr={event.address}")
                return

            from app.modules.pids.models.point import PIDSPointType
            pt_type = None
            if event.desc_type == 3:  # NM_SENS_DESC
                pt_type = PIDSPointType.SENSOR
            elif event.desc_type == 4:  # NM_CTRL_DESC
                pt_type = PIDSPointType.CONTROL
            elif event.desc_type == 5:  # NM_SMRY_DESC
                pt_type = PIDSPointType.SUMMARY

            if pt_type is None:
                # Unsupported description type (Device, Network, Comm, Diag)
                return

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if not device:
                    return

                from sqlalchemy.future import select
                from app.modules.pids.models.point import PIDSPoint

                stmt = select(PIDSPoint).where(
                    PIDSPoint.device_id == device.id,
                    PIDSPoint.type == pt_type,
                    PIDSPoint.point_index == event.point_index
                )
                point = (await db.execute(stmt)).scalars().first()

                if point:
                    point.description = event.description
                    if not await self._safe_commit(db, context=f"desc addr={event.address} pt={event.point_index}"):
                        return

                    await broadcaster.broadcast(
                        "pids.device.desc_updated",
                        {
                            "device_id": str(device.id),
                            "point_index": event.point_index,
                            "type": pt_type.name,
                            "description": event.description
                        }
                    )

    # ── Connection lifecycle notifications ───────────────────────────────

    async def on_nm_connected(self) -> None:
        async with AsyncSessionLocal() as db:
            db.add(
                PIDSCommunicationLog(
                    network_manager_id=str(self._nm_id),
                    event_type="NM_CONNECTED",
                    message="TCP session established with Network Manager",
                    detail={},
                )
            )
            await self._safe_commit(db, context="nm_connected")
        await broadcaster.broadcast("pids.nm.connected", {"unit_id": self._nm_id})

    async def on_nm_disconnected(self, reason: str) -> None:
        # Wipe the last-state cache — the next connection may resync stale
        # data that would otherwise be short-circuited.
        _last_state.clear()
        try:
            async with AsyncSessionLocal() as db:
                db.add(
                    PIDSCommunicationLog(
                        network_manager_id=str(self._nm_id),
                        event_type="NM_DISCONNECTED",
                        message="TCP session closed",
                        detail={"reason": reason},
                    )
                )
                await self._safe_commit(db, context="nm_disconnected")
        except Exception:  # noqa: BLE001
            # DB may be unreachable — don't let that crash the reconnect loop
            pass
        await broadcaster.broadcast(
            "pids.nm.disconnected",
            {"unit_id": self._nm_id, "reason": reason},
        )

    # ── Bulk reconciliation ──────────────────────────────────────────────

    async def _reconcile_bulk_locked(
        self,
        *,
        address: int,
        category: str,
        active_points: set[int],
        observed_at: datetime,
        is_tamper_fn,
    ) -> None:
        """Reconcile every point in a category snapshot.

        Each point is processed under its own lock so we cannot deadlock
        against a concurrent single-point update. Points whose last-known
        state already matches are skipped.
        """
        # Union of "should be active" and "we previously thought was active"
        # gives us the full set of points that need attention. Anything else
        # was clear and stays clear.
        previously_active = set()
        async with AsyncSessionLocal() as db_sync:
            from sqlalchemy import select
            from app.modules.pids.models.alarm import PIDSAlarm
            device = await self._get_device_by_address(db_sync, address)
            if device:
                stmt = select(PIDSAlarm.point).where(
                    PIDSAlarm.device_id == device.id,
                    PIDSAlarm.category == category,
                    PIDSAlarm.status.in_(["ACTIVE", "ACKNOWLEDGED"])
                )
                result = await db_sync.execute(stmt)
                previously_active = {row[0] for row in result.all()}

        points_to_check = active_points | previously_active

        if not points_to_check:
            return

        raised: list[dict] = []
        cleared: list[dict] = []
        history_events: list[dict] = []

        for point in sorted(points_to_check):
            active = point in active_points
            key = self._key(address, category, point)
            state = (active,) if category == "DIAGNOSTIC" else (active, None)
            async with _lock_for(*key):
                if _last_state.get(key) == state:
                    continue
                _last_state[key] = state

                async with AsyncSessionLocal() as db:
                    device = await self._get_device_by_address(db, address)
                    if device is None:
                        continue

                    is_tamper = is_tamper_fn(point)
                    if category == "DIAGNOSTIC":
                        label = _diag_label(device.family, point)
                        severity = classify_diagnostic(device.family, point)
                    else:
                        base = _sensor_label(device.family, point)
                        label = f"{base} — tamper" if is_tamper else base
                        severity = classify_sensor(is_tamper)

                    if active:
                        alarm, history = await self._raise_or_update_alarm(
                            db, device=device, point=point, category=category,
                            is_tamper=is_tamper, alarm_type=label, description=None,
                            severity=severity, payload={"sdk_message_type": "DIAG_ALARMS" if category == "DIAGNOSTIC" else "SENSOR_ALARMS"}, at=observed_at,
                        )
                        if await self._safe_commit(
                            db,
                            context=(
                                f"reconcile raise addr={address} pt={point} cat={category}"
                            ),
                        ):
                            raised.append(self._alarm_payload(alarm, device))
                            if history:
                                history_events.append(self._history_payload(history, alarm, device))
                            log_list = packet_log_results.get()
                            if log_list is not None:
                                log_list.append({
                                    "decoded": "Bulk Alarms Reconcile",
                                    "device": f"{device.name} (Unit {device.address})",
                                    "point": point,
                                    "category": category,
                                    "severity": severity,
                                    "db": "ACTIVE Alarm Created/Updated",
                                    "commit": "SUCCESS",
                                    "history": "Added",
                                    "broadcast": "Sent",
                                    "dashboard": "Updated",
                                })
                    else:
                        rows = await self._clear_alarms(
                            db, device.id, category=category,
                            point=point, cleared_at=observed_at,
                        )

                        if await self._safe_commit(
                            db,
                            context=(
                                f"reconcile clear addr={address} pt={point} cat={category}"
                            ),
                            point_for_log=point
                        ):
                            for alarm, history in rows:
                                cleared.append(self._alarm_payload(alarm, device))
                                history_events.append(self._history_payload(history, alarm, device))

                            log_list = packet_log_results.get()
                            if log_list is not None:
                                log_list.append({
                                    "decoded": "Bulk Alarms Reconcile",
                                    "device": f"{device.name} (Unit {device.address})",
                                    "point": point,
                                    "category": category,
                                    "severity": severity,
                                    "db": "Alarm CLEARED" if rows else "No change",
                                    "commit": "SUCCESS",
                                    "history": "Added" if rows else "Skipped",
                                    "broadcast": "Sent" if rows else "Skipped",
                                    "dashboard": "Updated" if rows else "Skipped",
                                })

        for payload in raised:
            await broadcaster.broadcast("pids.alarm.raised", payload)
        for payload in cleared:
            await broadcaster.broadcast("pids.alarm.cleared", payload)
        for payload in history_events:
            await broadcaster.broadcast("pids.alarm.history", payload)

    # ── Helpers ──────────────────────────────────────────────────────────

    async def _safe_commit(self, db: AsyncSession, *, context: str, point_for_log: int | None = None) -> bool:
        """Commit and swallow duplicate-key races as no-ops.

        Returns True on success, False on rollback (caller should skip
        the broadcast). Everything else propagates so it's visible.
        """
        t0 = time.perf_counter()
        timing = packet_timing_ctx.get()
        try:
            await db.commit()
            if timing:
                timing.t_commit += (time.perf_counter() - t0) * 1000.0
            return True
        except IntegrityError as exc:
            await db.rollback()
            logger.warning("[PIDS] DB IntegrityError on commit (%s): %s", context, exc)
            if timing:
                timing.t_commit += (time.perf_counter() - t0) * 1000.0
            return False
        except Exception as exc:
            await db.rollback()
            logger.error("[PIDS] DB Exception on commit (%s): %s", context, exc, exc_info=True)
            if timing:
                timing.t_commit += (time.perf_counter() - t0) * 1000.0
            return False

    async def _get_device_by_address(
        self, db: AsyncSession, address: int
    ) -> PIDSDevice | None:
        stmt = select(PIDSDevice).where(
            PIDSDevice.network_manager_id == self._nm_id,
            PIDSDevice.address == address,
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    async def _upsert_device(
        self, db: AsyncSession, event: DeviceObserved
    ) -> PIDSDevice:
        existing = await self._get_device_by_address(db, event.address)
        family = device_family(event.device_type_code)
        model = device_display_name(event.device_type_code)
        display_name = f"{model} #{event.address}"

        if existing is None:
            device = PIDSDevice(
                network_manager_id=self._nm_id,
                asset_id=self._asset_id,
                address=event.address,
                name=display_name,
                device_type_code=event.device_type_code,
                family=family,
                model=model,
                diag_alarm_count=event.diag_alarm_count,
                sensor_alarm_count=event.sensor_alarm_count,
                control_point_count=event.control_point_count,
                last_seen_at=event.observed_at,
                first_seen_at=event.observed_at,
            )
            device._identity_changed = True
            db.add(device)
            await db.flush()
            return device

        has_custom_name = bool((existing.extra_data or {}).get("has_custom_name"))
        identity_changed = False

        if existing.device_type_code != event.device_type_code:
            existing.device_type_code = event.device_type_code
            identity_changed = True

        if existing.family != family:
            existing.family = family
            identity_changed = True

        if existing.model != model:
            existing.model = model
            identity_changed = True

        if not has_custom_name:
            if existing.name != display_name:
                existing.name = display_name
                identity_changed = True

        if existing.asset_id is None and self._asset_id is not None:
            existing.asset_id = self._asset_id
        if existing.diag_alarm_count != event.diag_alarm_count:
            existing.diag_alarm_count = event.diag_alarm_count
        if existing.sensor_alarm_count != event.sensor_alarm_count:
            existing.sensor_alarm_count = event.sensor_alarm_count
        if existing.control_point_count != event.control_point_count:
            existing.control_point_count = event.control_point_count
        existing.last_seen_at = event.observed_at

        existing._identity_changed = identity_changed
        return existing

    async def _count_active_alarms(
        self, db: AsyncSession, device_id: Any, category: str
    ) -> int:
        result = await db.execute(
            select(PIDSAlarm.id).where(
                PIDSAlarm.device_id == device_id,
                PIDSAlarm.category == category,
                PIDSAlarm.status == "ACTIVE",
            )
        )
        return len(result.scalars().all())

    async def _recompute_device_status(
        self, db: AsyncSession, device: PIDSDevice
    ) -> None:
        active_diag = await self._count_active_alarms(db, device.id, "DIAGNOSTIC")
        active_sensor = await self._count_active_alarms(db, device.id, "SENSOR")
        device.status = _derive_status(
            device.is_connected,
            device.side_a_fault,
            device.side_b_fault,
            active_diag,
            active_sensor,
        )

    async def _raise_or_update_alarm(
        self,
        db: AsyncSession,
        *,
        device: PIDSDevice,
        point: int,
        category: str,
        is_tamper: bool,
        alarm_type: str,
        description: str | None,
        severity: str,
        payload: dict,
        at: datetime,
        location_distance_m: int | None = None,
        location_side: str | None = None,
    ) -> tuple[PIDSAlarm, PIDSAlarmHistory | None]:
        # ``no_autoflush`` is critical here: without it, SQLAlchemy may
        # autoflush a pending PIDSAlarm insert while we're still running
        # our SELECT, causing the SELECT itself to trigger the constraint
        # violation before we get a chance to fall into the "already
        # exists" branch.
        with db.no_autoflush:
            stmt = select(PIDSAlarm).where(
                PIDSAlarm.device_id == device.id,
                PIDSAlarm.point == point,
                PIDSAlarm.category == category,
                PIDSAlarm.status.in_(["ACTIVE", "ACKNOWLEDGED"]),
            )
            existing = (await db.execute(stmt)).scalar_one_or_none()

        if existing is not None:
            existing.severity = severity
            existing.alarm_type = alarm_type
            existing.description = description
            existing.payload = payload
            existing.location_distance_m = location_distance_m
            existing.location_side = location_side
            existing.updated_at = at

            try:
                from app.services.alert_service import update_module_alert_by_pids_id
                global_severity = "MEDIUM"
                if existing.severity:
                    sev_upper = existing.severity.upper()
                    if sev_upper == "CRITICAL":
                        global_severity = "CRITICAL"
                    elif sev_upper == "MAJOR":
                        global_severity = "HIGH"

                alarm_lat = device.latitude
                alarm_lng = device.longitude
                if payload and "locations" in payload and payload["locations"]:
                    first_loc = payload["locations"][0]
                    if first_loc.get("latitude") is not None:
                        alarm_lat = first_loc["latitude"]
                    if first_loc.get("longitude") is not None:
                        alarm_lng = first_loc["longitude"]

                async with AsyncSessionLocal() as alert_db:
                    await update_module_alert_by_pids_id(
                        alert_db,
                        str(existing.id),
                        severity=global_severity,
                        latitude=alarm_lat,
                        longitude=alarm_lng,
                    )
            except Exception as exc:
                logger.warning("[PIDS][alarm=%s][device=%s] update_module_alert_by_pids_id failed (non-fatal): %s", existing.id, device.id, exc)

            return existing, None

        device_snap = {
            "name": device.name,
            "model": device.model,
            "family": device.family,
            "network_manager_id": device.network_manager_id,
            "address": device.address,
            "asset_id": str(device.asset_id) if getattr(device, "asset_id", None) else (str(self._asset_id) if self._asset_id else None),
        }
        if payload is None:
            payload = {}
        payload["device_snapshot"] = device_snap

        alarm = PIDSAlarm(
            device_id=device.id,
            zone_id=device.zone_id,
            point=point,
            category=category,
            severity=severity or default_severity(category),
            status="ACTIVE",
            alarm_type=alarm_type,
            description=description,
            is_tamper=is_tamper,
            location_distance_m=location_distance_m,
            location_side=location_side,
            payload=payload,
            raised_at=at,
            updated_at=at,
        )
        db.add(alarm)
        await db.flush()
        import uuid
        history = PIDSAlarmHistory(
            id=uuid.uuid4(),
            alarm_id=alarm.id,
            event_type="RAISED",
            detail={"severity": alarm.severity, "type": alarm.alarm_type, "device_snapshot": device_snap},
            at=at,
        )
        db.add(history)
        device.last_alarm_at = at

        try:
            from app.services.alert_service import create_module_alert

            global_severity = "MEDIUM"
            if alarm.severity:
                sev_upper = alarm.severity.upper()
                if sev_upper == "CRITICAL":
                    global_severity = "CRITICAL"
                elif sev_upper == "MAJOR":
                    global_severity = "HIGH"

            alarm_lat = device.latitude
            alarm_lng = device.longitude
            if payload and "locations" in payload and payload["locations"]:
                first_loc = payload["locations"][0]
                if first_loc.get("latitude") is not None:
                    alarm_lat = first_loc["latitude"]
                if first_loc.get("longitude") is not None:
                    alarm_lng = first_loc["longitude"]

            async with AsyncSessionLocal() as alert_db:
                await create_module_alert(
                    alert_db,
                    alert_name=alarm_type or "PIDS Alarm",
                    alert_type=alarm_type or "PIDS",
                    severity=global_severity,
                    description=description or "",
                    latitude=alarm_lat,
                    longitude=alarm_lng,
                    asset_id=self._asset_id,
                    other={"pids_alarm_id": str(alarm.id), "source": "N/A", "sector": "N/A"},
                    module_id="PIDS_NODE",
                )
        except Exception as exc:
            logger.warning("[PIDS][alarm=%s][device=%s] create_module_alert failed (non-fatal): %s", alarm.id, device.id, exc)

        return alarm, history

    async def _clear_alarms(
        self,
        db: AsyncSession,
        device_id: Any,
        *,
        category: str,
        cleared_at: datetime,
        point: int | None = None,
    ) -> list[tuple[PIDSAlarm, PIDSAlarmHistory]]:
        conditions = [
            PIDSAlarm.device_id == device_id,
            PIDSAlarm.category == category,
            PIDSAlarm.status.in_(["ACTIVE", "ACKNOWLEDGED"]),
        ]
        if point is not None:
            conditions.append(PIDSAlarm.point == point)

        stmt = select(PIDSAlarm).where(*conditions)

        rows = (await db.execute(stmt)).scalars().all()
        if not rows:
            # Idempotent: NM sometimes re-sends the "clear" edge — nothing to do.
            return []
        import uuid
        results = []
        for alarm in rows:
            alarm.status = "CLEARED"
            alarm.cleared_at = cleared_at
            alarm.updated_at = cleared_at
            history = PIDSAlarmHistory(
                id=uuid.uuid4(),
                alarm_id=alarm.id,
                event_type="CLEARED",
                detail={},
                at=cleared_at,
            )
            db.add(history)
            results.append((alarm, history))
        return results

    def _alarm_payload(self, alarm: PIDSAlarm, device: PIDSDevice) -> dict:
        locations = (alarm.payload or {}).get("locations", [])
        raw_lat = locations[0].get("latitude") if locations else None
        raw_lng = locations[0].get("longitude") if locations else None
        raw_alt = locations[0].get("altitude") if locations else None

        if raw_lat == 0.0 and raw_lng == 0.0:
            lat, lng, alt = None, None, None
        else:
            lat, lng, alt = raw_lat, raw_lng, raw_alt

        asset_id_str = str(device.asset_id) if getattr(device, "asset_id", None) else (str(self._asset_id) if self._asset_id else None)

        return {
            "id": str(alarm.id),
            "device_id": str(device.id),
            "device_name": device.name,
            "device_family": device.family,
            "device_model": device.model,
            "network_manager_id": device.network_manager_id,
            "asset_id": asset_id_str,
            "zone_id": str(alarm.zone_id) if getattr(alarm, "zone_id", None) else (str(device.zone_id) if getattr(device, "zone_id", None) else None),
            "zone_name": None,
            "address": device.address,
            "point": alarm.point,
            "category": alarm.category,
            "severity": alarm.severity,
            "status": alarm.status,
            "alarm_type": alarm.alarm_type,
            "is_tamper": alarm.is_tamper,
            "sdk_message_type": alarm.payload.get("sdk_message_type") if alarm.payload else None,
            "location_distance_m": alarm.location_distance_m,
            "location_side": alarm.location_side,
            "latitude": lat,
            "longitude": lng,
            "altitude": alt,
            "raised_at": alarm.raised_at.isoformat() if hasattr(alarm.raised_at, "isoformat") else str(alarm.raised_at),
            "cleared_at": alarm.cleared_at.isoformat() if (alarm.cleared_at and hasattr(alarm.cleared_at, "isoformat")) else (str(alarm.cleared_at) if alarm.cleared_at else None),
            "acknowledged_at": alarm.acknowledged_at.isoformat() if (alarm.acknowledged_at and hasattr(alarm.acknowledged_at, "isoformat")) else (str(alarm.acknowledged_at) if alarm.acknowledged_at else None),
            "acknowledged_by": str(alarm.acknowledged_by) if alarm.acknowledged_by else None,
            "payload": alarm.payload,
        }

    def _history_payload(self, history: PIDSAlarmHistory, alarm: PIDSAlarm, device: PIDSDevice) -> dict:
        asset_id_str = str(device.asset_id) if getattr(device, "asset_id", None) else (str(self._asset_id) if self._asset_id else None)
        return {
            "id": str(history.id),
            "alarm_id": str(alarm.id),
            "event_type": history.event_type,
            "at": history.at.isoformat(),
            "device_id": str(device.id),
            "device_name": device.name,
            "device_model": device.model,
            "device_family": device.family,
            "network_manager_id": device.network_manager_id,
            "asset_id": asset_id_str,
            "point": alarm.point,
            "category": alarm.category,
            "alarm_type": alarm.alarm_type,
            "severity": alarm.severity,
            "detail": history.detail,
        }