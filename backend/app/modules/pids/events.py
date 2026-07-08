"""
Domain events emitted by the NMI parser layer.

The TCP client hands each decoded NMI frame off to the event processor as one
of these dataclasses. Downstream code (services, WebSocket broadcaster) never
touches raw bytes.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone


def _now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class DeviceObserved:
    """A device was reported by NM_MT_DEVC_TYPE (solicited or unsolicited)."""

    address: int
    device_type_code: int
    diag_alarm_count: int
    sensor_alarm_count: int
    control_point_count: int
    observed_at: datetime


@dataclass(frozen=True)
class CommStatusChanged:
    """A device's communication status was reported by NM_MT_COMM_STAT."""

    address: int
    connected: bool
    side_a_fault: bool
    side_b_fault: bool
    observed_at: datetime


@dataclass(frozen=True)
class DiagAlarmChanged:
    """A single diagnostic point transitioned (NM_MT_DIAG_ALARM)."""

    address: int
    point: int
    active: bool
    observed_at: datetime


@dataclass(frozen=True)
class DiagAlarmsSnapshot:
    """Bulk diagnostic-alarm state (NM_MT_DIAG_ALARMS response)."""

    address: int
    states: tuple[bool, ...]     # index 0 → point 1
    observed_at: datetime


@dataclass(frozen=True)
class SensorAlarmChanged:
    """A single sensor point transitioned (NM_MT_SENSOR_ALARM)."""

    address: int
    point: int
    alarm: bool
    tamper: bool
    # Distance-along-cable in metres for the *first* active location, if the
    # sensor is a ranging device. None otherwise. The full location list is
    # kept for the diagnostics UI but the primary distance drives the "map
    # position" fields on the alarm row.
    primary_distance_m: int | None
    primary_side: str | None       # "A" | "B" | None
    location_count: int
    observed_at: datetime


@dataclass(frozen=True)
class SensorAlarmsSnapshot:
    """Bulk sensor-alarm state (NM_MT_SENSOR_ALARMS response)."""

    address: int
    # index 0 → point 1
    states: tuple[tuple[bool, bool], ...]      # (alarm, tamper)
    observed_at: datetime


@dataclass(frozen=True)
class NMVersion:
    """The NM software version (NM_MT_VERSION)."""

    version_string: str
    observed_at: datetime


@dataclass(frozen=True)
class DeviceDatabaseVersion:
    """Device database version (NM_MT_DB_VERSION)."""

    address: int
    db_version: int         # 0 = factory default, 0xFFFF = not applicable
    observed_at: datetime


# Convenience factory used by the parser (keeps `_now()` in one place).
def now() -> datetime:
    return _now()
