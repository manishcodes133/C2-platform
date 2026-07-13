"""
Domain events emitted by the NMI parser layer.

The TCP client hands each decoded NMI frame off to the event processor as one
of these dataclasses. Downstream code (services, WebSocket broadcaster) never
touches raw bytes.
"""

from __future__ import annotations

import contextvars
from dataclasses import dataclass
from datetime import datetime, timezone


def _now() -> datetime:
    return datetime.now(timezone.utc)


packet_log_results = contextvars.ContextVar("packet_log_results", default=None)
packet_corr_id = contextvars.ContextVar("packet_corr_id", default="-")

@dataclass
class PacketTiming:
    t_receive: float = 0.0
    t_decode: float = 0.0
    t_process: float = 0.0
    t_db: float = 0.0
    t_commit: float = 0.0
    t_broadcast: float = 0.0
    t_total: float = 0.0

packet_timing_ctx = contextvars.ContextVar("packet_timing_ctx", default=None)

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
class CommunicationStateChanged:
    address: int
    connected: bool
    side_a_fault: bool
    side_b_fault: bool
    observed_at: datetime

# Legacy alias for backward compatibility during migration
CommStatusChanged = CommunicationStateChanged


@dataclass(frozen=True)
class DeviceHealthUpdated:
    address: int
    comm_fail: bool
    comm_side_fault: bool
    critical_diagnostic: bool
    warning_diagnostic: bool
    enclosure_tamper: bool
    observed_at: datetime


@dataclass(frozen=True)
class SensorTroubleDetected:
    address: int
    total_points: int
    compromised_points: tuple[int, ...]
    observed_at: datetime


@dataclass(frozen=True)
class AlarmRaised:
    address: int
    point: int
    tamper: bool
    observed_at: datetime


@dataclass(frozen=True)
class AlarmCleared:
    address: int
    point: int
    observed_at: datetime


@dataclass(frozen=True)
class LocationUpdated:
    address: int
    point: int
    distance: float
    latitude: float
    longitude: float
    altitude: float
    active: bool
    tamper: bool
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
class SensorAlarmReceived:
    """A single sensor point alarm message (NM_MT_SENSOR_ALARM)."""

    address: int
    point: int
    is_alarm: bool
    is_tamper: bool
    locations: tuple[tuple[float, float, float, float], ...]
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


@dataclass(frozen=True)
class PointCapabilityData:
    point_index: int
    is_in_use: bool
    has_alarm: bool
    has_tamper: bool
    has_pre_alarm: bool


@dataclass(frozen=True)
class SensorPointsDiscovered:
    """Sensor points definitions derived from SENSOR_INUSE."""

    address: int
    points: tuple[PointCapabilityData, ...]
    observed_at: datetime


@dataclass(frozen=True)
class ControlPointsDiscovered:
    """Control points definitions derived from CONTROL_INUSE."""

    address: int
    points: tuple[PointCapabilityData, ...]
    observed_at: datetime


@dataclass(frozen=True)
class SummaryPointsDiscovered:
    """Summary points definitions derived from SMRY_INUSE."""

    address: int
    points: tuple[PointCapabilityData, ...]
    observed_at: datetime


@dataclass(frozen=True)
class PointDescriptionReceived:
    """A description for a point derived from DESC."""

    address: int
    point_index: int
    desc_type: int
    is_user_desc: bool
    description: str
    observed_at: datetime


# Convenience factory used by the parser (keeps `_now()` in one place).
def now() -> datetime:
    return _now()
