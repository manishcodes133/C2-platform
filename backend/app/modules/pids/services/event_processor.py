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

Every state transition is logged. See ``pids.processor.*`` log lines.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal

from ..events import (
    CommStatusChanged,
    DeviceDatabaseVersion,
    DeviceObserved,
    DiagAlarmChanged,
    DiagAlarmsSnapshot,
    NMVersion,
    SensorAlarmChanged,
    SensorAlarmsSnapshot,
)
from ..models import (
    PIDSAlarm,
    PIDSAlarmHistory,
    PIDSCommunicationLog,
    PIDSDevice,
    PIDSSensorHealth,
)
from ..protocol.constants import device_display_name, device_family
from ..websocket import broadcaster
from .vocabulary import (
    classify_diagnostic,
    classify_sensor,
    default_severity,
)

logger = logging.getLogger(__name__)


# ── Device-family point labels (spec § "* point assignments") ────────────────
_DIAG_LABELS: dict[str, dict[int, str]] = {
    "silver": {
        1: "Enclosure Tamper",
        2: "Program Flash Error",
        3: "RAM Error",
        4: "Processor Boot Fail",
        5: "Option Card Fail",
        6: "8V Rail Fault",
        7: "3V3 Rail Fault",
        8: "5V Rail Fault",
        9: "2V5 Rail Fault",
        10: "Battery Fault",
        11: "Input Power Fail",
        12: "Side A Cable Supervision",
        13: "Side B Cable Supervision",
        14: "Side A Interference (Jam)",
        15: "Side B Interference (Jam)",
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
_last_state: dict[tuple[int, str, int], tuple] = {}
_locks: dict[tuple[int, str, int], asyncio.Lock] = defaultdict(asyncio.Lock)


def _lock_for(address: int, category: str, point: int) -> asyncio.Lock:
    return _locks[(address, category, point)]


class EventProcessor:
    """Handles all domain events emitted by the NMI TCP client."""

    def __init__(self, network_manager_id: int) -> None:
        self._nm_id = network_manager_id

    # ── Public entry points (one per event type) ─────────────────────────

    async def on_device_observed(self, event: DeviceObserved) -> None:
        logger.debug(
            "pids.processor.device_observed address=%d type=0x%04X",
            event.address, event.device_type_code,
        )
        broadcast_payload: dict | None = None
        async with AsyncSessionLocal() as db:
            device = await self._upsert_device(db, event)
            try:
                await db.commit()
            except IntegrityError as exc:
                await db.rollback()
                logger.warning(
                    "pids.processor.device_upsert.integrity address=%d error=%s",
                    event.address, exc.orig,
                )
                # Re-fetch; another worker likely inserted it.
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    logger.error(
                        "pids.processor.device_upsert.lost address=%d",
                        event.address,
                    )
                    return
            # Capture primitives while session is open
            broadcast_payload = {
                "device_id": str(device.id),
                "address": device.address,
                "model": device.model,
                "family": device.family,
                "status": device.status,
            }
        if broadcast_payload:
            await broadcaster.broadcast("pids.device.registered", broadcast_payload)

    async def on_comm_status(self, event: CommStatusChanged) -> None:
        key = (event.address, "COMMUNICATION", 0)
        state = (event.connected, event.side_a_fault, event.side_b_fault)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                logger.debug(
                    "pids.processor.comm_status.skipped address=%d state=%s",
                    event.address, state,
                )
                return
            _last_state[key] = state

            # Capture primitive values for broadcast BEFORE the session closes
            broadcast_payload: dict | None = None

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    logger.debug(
                        "pids.processor.comm_status.unknown_device address=%d",
                        event.address,
                    )
                    return

                logger.info(
                    "pids.processor.comm_status address=%d connected=%s sideA=%s sideB=%s",
                    event.address, event.connected,
                    event.side_a_fault, event.side_b_fault,
                )
                device.is_connected = event.connected
                device.side_a_fault = event.side_a_fault
                device.side_b_fault = event.side_b_fault
                device.last_communication_at = event.observed_at
                device.last_seen_at = event.observed_at
                device.status = _derive_status(
                    event.connected,
                    event.side_a_fault,
                    event.side_b_fault,
                    await self._count_active_alarms(db, device.id, "DIAGNOSTIC"),
                    await self._count_active_alarms(db, device.id, "SENSOR"),
                )

                db.add(
                    PIDSSensorHealth(
                        device_id=device.id,
                        at=event.observed_at,
                        is_connected=event.connected,
                        side_a_fault=event.side_a_fault,
                        side_b_fault=event.side_b_fault,
                        status=device.status,
                        detail={
                            "reason": "comm_status",
                            "side_a_fault": event.side_a_fault,
                            "side_b_fault": event.side_b_fault,
                        },
                    )
                )
                db.add(
                    PIDSCommunicationLog(
                        network_manager_id=str(self._nm_id),
                        device_id=device.id,
                        event_type=(
                            "DEVICE_CONNECTED" if event.connected else "DEVICE_DISCONNECTED"
                        ),
                        message=(
                            "Device online" if event.connected else "Device offline"
                        ),
                        detail={
                            "side_a_fault": event.side_a_fault,
                            "side_b_fault": event.side_b_fault,
                        },
                        at=event.observed_at,
                    )
                )

                if event.connected:
                    await self._clear_alarms(
                        db, device.id, category="COMMUNICATION",
                        cleared_at=event.observed_at,
                    )
                else:
                    await self._raise_or_update_alarm(
                        db,
                        device=device,
                        point=0,
                        category="COMMUNICATION",
                        is_tamper=False,
                        alarm_type="Communication loss",
                        description="Network Manager reports device offline",
                        severity="CRITICAL",
                        payload={
                            "side_a_fault": event.side_a_fault,
                            "side_b_fault": event.side_b_fault,
                        },
                        at=event.observed_at,
                    )

                if not await self._safe_commit(db, context=f"comm_status addr={event.address}"):
                    return

                # Capture primitives while session is still open
                broadcast_payload = {
                    "device_id": str(device.id),
                    "address": device.address,
                    "connected": event.connected,
                    "side_a_fault": event.side_a_fault,
                    "side_b_fault": event.side_b_fault,
                    "status": device.status,
                    "at": event.observed_at,
                }

            # Broadcast AFTER session closed, using captured primitives
            if broadcast_payload:
                await broadcaster.broadcast(
                    "pids.communication.changed", broadcast_payload,
                )

    async def on_diag_alarm(self, event: DiagAlarmChanged) -> None:
        key = (event.address, "DIAGNOSTIC", event.point)
        state = (event.active,)
        async with _lock_for(*key):
            if _last_state.get(key) == state:
                logger.debug(
                    "pids.processor.diag_alarm.skipped address=%d point=%d active=%s",
                    event.address, event.point, event.active,
                )
                return
            _last_state[key] = state

            async with AsyncSessionLocal() as db:
                device = await self._get_device_by_address(db, event.address)
                if device is None:
                    logger.debug(
                        "pids.processor.diag_alarm.unknown_device address=%d",
                        event.address,
                    )
                    return
                label = _diag_label(device.family, event.point)
                severity = classify_diagnostic(label)
                logger.info(
                    "pids.processor.diag_alarm address=%d point=%d active=%s label=%r",
                    event.address, event.point, event.active, label,
                )

                if event.active:
                    alarm = await self._raise_or_update_alarm(
                        db,
                        device=device,
                        point=event.point,
                        category="DIAGNOSTIC",
                        is_tamper=False,
                        alarm_type=label,
                        description=None,
                        severity=severity,
                        payload={},
                        at=event.observed_at,
                    )
                    await self._recompute_device_status(db, device)
                    if not await self._safe_commit(
                        db, context=f"diag_alarm addr={event.address} pt={event.point}"
                    ):
                        return
                    payload = self._alarm_payload(alarm, device)
                    await broadcaster.broadcast("pids.alarm.raised", payload)
                else:
                    cleared = await self._clear_alarms(
                        db, device.id,
                        category="DIAGNOSTIC",
                        point=event.point,
                        cleared_at=event.observed_at,
                    )
                    await self._recompute_device_status(db, device)
                    if not await self._safe_commit(
                        db, context=f"diag_alarm clear addr={event.address} pt={event.point}"
                    ):
                        return
                    for alarm in cleared:
                        payload = self._alarm_payload(alarm, device)
                        await broadcaster.broadcast("pids.alarm.cleared", payload)

    async def on_diag_alarms(self, event: DiagAlarmsSnapshot) -> None:
        active_points = {i + 1 for i, s in enumerate(event.states) if s}
        logger.debug(
            "pids.processor.diag_alarms address=%d points=%d active=%d",
            event.address, len(event.states), len(active_points),
        )
        await self._reconcile_bulk_locked(
            address=event.address,
            category="DIAGNOSTIC",
            active_points=active_points,
            observed_at=event.observed_at,
            is_tamper_fn=lambda _p: False,
        )

    async def on_sensor_alarm(self, event: SensorAlarmChanged) -> None:
        # Two logical alarms per point: sensor + tamper. Serialise them
        # independently since they are separate rows.
        for is_tamper, active in ((False, event.alarm), (True, event.tamper)):
            category = "TAMPER" if is_tamper else "SENSOR"
            key = (event.address, category, event.point)
            state = (active, event.primary_distance_m)
            async with _lock_for(*key):
                if _last_state.get(key) == state:
                    logger.debug(
                        "pids.processor.sensor_alarm.skipped "
                        "address=%d point=%d cat=%s active=%s",
                        event.address, event.point, category, active,
                    )
                    continue
                _last_state[key] = state

                async with AsyncSessionLocal() as db:
                    device = await self._get_device_by_address(db, event.address)
                    if device is None:
                        continue

                    base_label = _sensor_label(device.family, event.point)
                    label = f"{base_label} — tamper" if is_tamper else base_label
                    severity = classify_sensor(label, is_tamper)
                    logger.info(
                        "pids.processor.sensor_alarm address=%d point=%d cat=%s "
                        "active=%s distance=%s side=%s",
                        event.address, event.point, category, active,
                        event.primary_distance_m, event.primary_side,
                    )

                    if active:
                        alarm = await self._raise_or_update_alarm(
                            db,
                            device=device,
                            point=event.point,
                            category=category,
                            is_tamper=is_tamper,
                            alarm_type=label,
                            description=None,
                            severity=severity,
                            payload={"location_count": event.location_count},
                            location_distance_m=event.primary_distance_m,
                            location_side=event.primary_side,
                            at=event.observed_at,
                        )
                        device.last_alarm_at = event.observed_at
                        await self._recompute_device_status(db, device)
                        if not await self._safe_commit(
                            db,
                            context=(
                                f"sensor_alarm addr={event.address} "
                                f"pt={event.point} cat={category}"
                            ),
                        ):
                            continue
                        payload = self._alarm_payload(alarm, device)
                        await broadcaster.broadcast("pids.alarm.raised", payload)
                    else:
                        cleared = await self._clear_alarms(
                            db, device.id,
                            category=category,
                            point=event.point,
                            cleared_at=event.observed_at,
                        )
                        await self._recompute_device_status(db, device)
                        if not await self._safe_commit(
                            db,
                            context=(
                                f"sensor_alarm clear addr={event.address} "
                                f"pt={event.point} cat={category}"
                            ),
                        ):
                            continue
                        for a in cleared:
                            payload = self._alarm_payload(a, device)
                            await broadcaster.broadcast("pids.alarm.cleared", payload)

    async def on_sensor_alarms(self, event: SensorAlarmsSnapshot) -> None:
        sensor_points = {i + 1 for i, (a, _t) in enumerate(event.states) if a}
        tamper_points = {i + 1 for i, (_a, t) in enumerate(event.states) if t}
        logger.debug(
            "pids.processor.sensor_alarms address=%d points=%d "
            "sensor_active=%d tamper_active=%d",
            event.address, len(event.states),
            len(sensor_points), len(tamper_points),
        )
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
        logger.info("pids.processor.nm_version version=%s", event.version_string)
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

    async def on_db_version(self, event: DeviceDatabaseVersion) -> None:
        async with AsyncSessionLocal() as db:
            device = await self._get_device_by_address(db, event.address)
            if device is None:
                return
            if device.db_version == event.db_version:
                logger.debug(
                    "pids.processor.db_version.skipped address=%d version=0x%04X",
                    event.address, event.db_version,
                )
                return
            logger.info(
                "pids.processor.db_version address=%d version=0x%04X",
                event.address, event.db_version,
            )
            device.db_version = event.db_version
            device.last_seen_at = event.observed_at
            device_id = str(device.id)
            if not await self._safe_commit(db, context=f"db_version addr={event.address}"):
                return
        await broadcaster.broadcast(
            "pids.device.db_version",
            {"device_id": device_id, "db_version": event.db_version},
        )

    # ── Connection lifecycle notifications ───────────────────────────────

    async def on_nm_connected(self) -> None:
        logger.info("pids.processor.nm_connected unit=%d", self._nm_id)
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
            logger.debug("pids.processor.nm_disconnected.db_error", exc_info=True)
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
        previously_active = {
            k[2] for k in _last_state
            if k[0] == address and k[1] == category and _last_state[k] and _last_state[k][0]
        }
        points_to_check = active_points | previously_active
        if not points_to_check:
            return

        raised: list[dict] = []
        cleared: list[dict] = []

        for point in sorted(points_to_check):
            active = point in active_points
            key = (address, category, point)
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
                        severity = classify_diagnostic(label)
                    else:
                        base = _sensor_label(device.family, point)
                        label = f"{base} — tamper" if is_tamper else base
                        severity = classify_sensor(label, is_tamper)

                    if active:
                        alarm = await self._raise_or_update_alarm(
                            db, device=device, point=point, category=category,
                            is_tamper=is_tamper, alarm_type=label, description=None,
                            severity=severity, payload={}, at=observed_at,
                        )
                        if await self._safe_commit(
                            db,
                            context=(
                                f"reconcile raise addr={address} pt={point} cat={category}"
                            ),
                        ):
                            raised.append(self._alarm_payload(alarm, device))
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
                        ):
                            for r in rows:
                                cleared.append(self._alarm_payload(r, device))

        for payload in raised:
            await broadcaster.broadcast("pids.alarm.raised", payload)
        for payload in cleared:
            await broadcaster.broadcast("pids.alarm.cleared", payload)

    # ── Helpers ──────────────────────────────────────────────────────────

    async def _safe_commit(self, db: AsyncSession, *, context: str) -> bool:
        """Commit and swallow duplicate-key races as no-ops.

        Returns True on success, False on rollback (caller should skip
        the broadcast). Everything else propagates so it's visible.
        """
        try:
            await db.commit()
            return True
        except IntegrityError as exc:
            await db.rollback()
            logger.warning(
                "pids.processor.integrity_error context=%s reason=duplicate_ignored error=%s",
                context, exc.orig,
            )
            return False
        except Exception:
            await db.rollback()
            logger.exception("pids.processor.commit_failed context=%s", context)
            raise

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
            db.add(device)
            await db.flush()
            logger.info(
                "pids.processor.device_registered address=%d model=%s family=%s",
                event.address, model, family,
            )
            return device

        existing.device_type_code = event.device_type_code
        existing.family = family
        existing.model = model
        existing.diag_alarm_count = event.diag_alarm_count
        existing.sensor_alarm_count = event.sensor_alarm_count
        existing.control_point_count = event.control_point_count
        existing.last_seen_at = event.observed_at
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
    ) -> PIDSAlarm:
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
                PIDSAlarm.status == "ACTIVE",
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
            logger.debug(
                "pids.processor.alarm.updated device=%s point=%d cat=%s severity=%s",
                device.address, point, category, severity,
            )
            return existing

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
        db.add(
            PIDSAlarmHistory(
                alarm_id=alarm.id,
                event_type="RAISED",
                detail={"severity": alarm.severity, "type": alarm.alarm_type},
                at=at,
            )
        )
        device.last_alarm_at = at
        logger.info(
            "pids.processor.alarm.raised device=%s point=%d cat=%s severity=%s type=%r",
            device.address, point, category, alarm.severity, alarm_type,
        )
        return alarm

    async def _clear_alarms(
        self,
        db: AsyncSession,
        device_id: Any,
        *,
        category: str,
        cleared_at: datetime,
        point: int | None = None,
    ) -> list[PIDSAlarm]:
        conditions = [
            PIDSAlarm.device_id == device_id,
            PIDSAlarm.category == category,
            PIDSAlarm.status == "ACTIVE",
        ]
        if point is not None:
            conditions.append(PIDSAlarm.point == point)
        stmt = select(PIDSAlarm).where(*conditions)
        rows = (await db.execute(stmt)).scalars().all()
        if not rows:
            # Idempotent: NM sometimes re-sends the "clear" edge — nothing to do.
            logger.debug(
                "pids.processor.alarm.clear.noop cat=%s point=%s",
                category, point,
            )
            return []
        for alarm in rows:
            alarm.status = "CLEARED"
            alarm.cleared_at = cleared_at
            alarm.updated_at = cleared_at
            db.add(
                PIDSAlarmHistory(
                    alarm_id=alarm.id,
                    event_type="CLEARED",
                    detail={},
                    at=cleared_at,
                )
            )
            logger.info(
                "pids.processor.alarm.cleared alarm_id=%s cat=%s point=%s",
                alarm.id, category, alarm.point,
            )
        return rows

    def _alarm_payload(self, alarm: PIDSAlarm, device: PIDSDevice) -> dict:
        return {
            "id": str(alarm.id),
            "device_id": str(device.id),
            "device_name": device.name,
            "device_model": device.model,
            "address": device.address,
            "point": alarm.point,
            "category": alarm.category,
            "severity": alarm.severity,
            "status": alarm.status,
            "alarm_type": alarm.alarm_type,
            "is_tamper": alarm.is_tamper,
            "location_distance_m": alarm.location_distance_m,
            "location_side": alarm.location_side,
            "latitude": device.latitude,
            "longitude": device.longitude,
            "raised_at": alarm.raised_at,
            "cleared_at": alarm.cleared_at,
        }
