"""
Typed NMI messages.

Each parser function takes the body bytes for its message type and returns a
strongly typed dataclass. Parsers are strict about minimum length but tolerant
of trailing bytes (the spec allows optional appended structures on some
messages, e.g. NM_MT_SENSOR_ALARM location structures).

Message layouts implemented here (from 00DA0209-001):

    0x00 NULL           — no body
    0x01 LOOPBACK       — 2 bytes, echoed inverted by peer
    0x02 DEVC_TYPE      — 10-byte record per device (address, type, counts)
    0x03 COMM_STAT      — 4-byte record per device (address, connected, flags)
    0x04 DIAG_ALARM     — device(2) + point(2) + state(1)
    0x05 DIAG_ALARMS    — device(2) + count(2) + packed status bits
    0x06 SENSOR_ALARM   — device(2) + point(2) + status(1) + locn_count(2) + locns
    0x07 SENSOR_ALARMS  — device(2) + count(2) + packed 2-bit statuses
    0x18 VERSION        — 4 bytes: X, Y, Z, build
    0x1E DB_VERSION     — device(2) + version(2)
"""

from __future__ import annotations

import struct
from dataclasses import dataclass, field
from typing import ClassVar

from .constants import MessageType


class MessageParseError(Exception):
    """Raised when a message body is shorter than the spec requires."""


# ── Message dataclasses ──────────────────────────────────────────────────────

@dataclass(frozen=True)
class NullMessage:
    MSG_TYPE: ClassVar[int] = MessageType.NULL


@dataclass(frozen=True)
class LoopbackMessage:
    MSG_TYPE: ClassVar[int] = MessageType.LOOPBACK
    byte1: int
    byte2: int


@dataclass(frozen=True)
class DeviceRecord:
    """One entry in an NM_MT_DEVC_TYPE response."""

    address: int              # 0 = Network Controller
    device_type: int          # NM_AG_* / NM_FP_* / ...
    diag_alarm_count: int
    sensor_alarm_count: int
    control_point_count: int


@dataclass(frozen=True)
class DeviceTypeMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DEVC_TYPE
    devices: tuple[DeviceRecord, ...]


@dataclass(frozen=True)
class CommStatusRecord:
    address: int
    connected: bool
    side_a_fault: bool
    side_b_fault: bool


@dataclass(frozen=True)
class CommStatusMessage:
    MSG_TYPE: ClassVar[int] = MessageType.COMM_STAT
    devices: tuple[CommStatusRecord, ...]


@dataclass(frozen=True)
class DiagAlarmMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DIAG_ALARM
    device_address: int
    point: int
    active: bool


@dataclass(frozen=True)
class DiagAlarmsMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DIAG_ALARMS
    device_address: int
    point_count: int
    # index 0 = point 1 (spec numbers points from 1); True == active.
    states: tuple[bool, ...]


@dataclass(frozen=True)
class SensorAlarmLocation:
    """One entry from the location-structure list on a ranging-sensor alarm.

    Only the shared 2-byte OmniTrax / FlexZone form is decoded — that's the
    only variant the first production release supports (matches the sensor
    families PIDS targets). The FiberPatrol variant is left as raw bytes on
    the parent message so future consumers can decode it without changes to
    this layer.
    """

    distance_m: int           # bits 0-13
    side_b: bool              # bit 14
    active: bool              # bit 15


@dataclass(frozen=True)
class SensorAlarmMessage:
    MSG_TYPE: ClassVar[int] = MessageType.SENSOR_ALARM
    device_address: int
    point: int
    alarm: bool               # bit 0
    tamper: bool              # bit 1
    locations: tuple[SensorAlarmLocation, ...] = field(default_factory=tuple)
    location_payload: bytes = b""   # untouched bytes past status+count


@dataclass(frozen=True)
class SensorAlarmsMessage:
    MSG_TYPE: ClassVar[int] = MessageType.SENSOR_ALARMS
    device_address: int
    point_count: int
    # index 0 = point 1; each tuple entry = (alarm, tamper)
    states: tuple[tuple[bool, bool], ...]


@dataclass(frozen=True)
class VersionMessage:
    MSG_TYPE: ClassVar[int] = MessageType.VERSION
    major: int
    minor: int
    revision: int
    build: int

    def to_string(self) -> str:
        # Spec example: bytes 02 03 02 06 → "2.32 build 6"
        return f"{self.major}.{self.minor}{self.revision} build {self.build}"


@dataclass(frozen=True)
class DatabaseVersionMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DB_VERSION
    device_address: int
    db_version: int           # 0xFFFF => not applicable


# ── Parsers ──────────────────────────────────────────────────────────────────

def _require(body: bytes, minimum: int, name: str) -> None:
    if len(body) < minimum:
        raise MessageParseError(
            f"{name}: need ≥ {minimum} bytes, got {len(body)}"
        )


def parse_null(body: bytes) -> NullMessage:
    return NullMessage()


def parse_loopback(body: bytes) -> LoopbackMessage:
    _require(body, 2, "LOOPBACK")
    return LoopbackMessage(byte1=body[0], byte2=body[1])


def parse_devc_type(body: bytes) -> DeviceTypeMessage:
    # Server response layout (spec § NM_MT_DEVC_TYPE server response):
    # per-device record = 10 bytes:
    #   addr(u16) type(u16) diag_count(u16) sensor_count(u16) ctrl_count(u16)
    if len(body) < 10:
        raise MessageParseError(f"DEVC_TYPE body too short: {len(body)}")
    if len(body) % 10 != 0:
        raise MessageParseError(
            f"DEVC_TYPE body must be a multiple of 10 bytes, got {len(body)}"
        )
    records: list[DeviceRecord] = []
    for offset in range(0, len(body), 10):
        addr, dev_type, diag_n, sens_n, ctrl_n = struct.unpack_from(
            "<HHHHH", body, offset
        )
        records.append(
            DeviceRecord(
                address=addr,
                device_type=dev_type,
                diag_alarm_count=diag_n,
                sensor_alarm_count=sens_n,
                control_point_count=ctrl_n,
            )
        )
    return DeviceTypeMessage(devices=tuple(records))


def parse_comm_stat(body: bytes) -> CommStatusMessage:
    # per-device record = 4 bytes: addr(u16) connected(u8) status(u8)
    if len(body) < 4:
        raise MessageParseError(f"COMM_STAT body too short: {len(body)}")
    if len(body) % 4 != 0:
        raise MessageParseError(
            f"COMM_STAT body must be a multiple of 4 bytes, got {len(body)}"
        )
    records: list[CommStatusRecord] = []
    for offset in range(0, len(body), 4):
        addr = struct.unpack_from("<H", body, offset)[0]
        connected = body[offset + 2] == 1
        flags = body[offset + 3]
        records.append(
            CommStatusRecord(
                address=addr,
                connected=connected,
                side_a_fault=bool(flags & 0x01),
                side_b_fault=bool(flags & 0x02),
            )
        )
    return CommStatusMessage(devices=tuple(records))


def parse_diag_alarm(body: bytes) -> DiagAlarmMessage:
    _require(body, 5, "DIAG_ALARM")
    addr, point = struct.unpack_from("<HH", body, 0)
    return DiagAlarmMessage(
        device_address=addr,
        point=point,
        active=body[4] == 1,
    )


def _unpack_bit_states(payload: bytes, count: int) -> tuple[bool, ...]:
    """Decode ``count`` 1-bit states from a packed byte array (LSB first)."""
    return tuple(
        bool(payload[i // 8] & (1 << (i % 8)))
        for i in range(count)
    )


def _unpack_two_bit_states(payload: bytes, count: int) -> tuple[tuple[bool, bool], ...]:
    """Decode ``count`` 2-bit (alarm, tamper) states, LSB-first packing.

    Spec § NM_MT_SENSOR_ALARMS: 2 bits per point; bit 0 = alarm, bit 1 = tamper.
    Example: byte 0xAA (10101010b) for 4 points → points 1,3 alarm+tamper,
    points 2,4 clear. The layout matches raw bit indexing where point *n*
    occupies bits (2n) and (2n+1) counting from bit 0 of byte 0.
    """
    out: list[tuple[bool, bool]] = []
    for i in range(count):
        bit_index = i * 2
        byte_index = bit_index // 8
        bit_offset = bit_index % 8
        b = payload[byte_index]
        alarm = bool(b & (1 << bit_offset))
        tamper = bool(b & (1 << (bit_offset + 1)))
        out.append((alarm, tamper))
    return tuple(out)


def parse_diag_alarms(body: bytes) -> DiagAlarmsMessage:
    _require(body, 4, "DIAG_ALARMS")
    addr, count = struct.unpack_from("<HH", body, 0)
    expected_bytes = (count + 7) // 8
    if len(body) - 4 < expected_bytes:
        raise MessageParseError(
            f"DIAG_ALARMS: need {expected_bytes} status bytes for {count} points, "
            f"got {len(body) - 4}"
        )
    payload = body[4 : 4 + expected_bytes]
    states = _unpack_bit_states(payload, count) if count else ()
    return DiagAlarmsMessage(
        device_address=addr,
        point_count=count,
        states=states,
    )


def parse_sensor_alarm(body: bytes) -> SensorAlarmMessage:
    _require(body, 7, "SENSOR_ALARM")
    addr, point = struct.unpack_from("<HH", body, 0)
    status = body[4]
    locn_count = struct.unpack_from("<H", body, 5)[0]

    locations: list[SensorAlarmLocation] = []
    payload = body[7:]
    fixed_len = 2 * locn_count
    if len(payload) >= fixed_len and locn_count > 0:
        for i in range(locn_count):
            word = struct.unpack_from("<H", payload, i * 2)[0]
            locations.append(
                SensorAlarmLocation(
                    distance_m=word & 0x3FFF,
                    side_b=bool(word & 0x4000),
                    active=bool(word & 0x8000),
                )
            )

    return SensorAlarmMessage(
        device_address=addr,
        point=point,
        alarm=bool(status & 0x01),
        tamper=bool(status & 0x02),
        locations=tuple(locations),
        location_payload=payload,
    )


def parse_sensor_alarms(body: bytes) -> SensorAlarmsMessage:
    _require(body, 4, "SENSOR_ALARMS")
    addr, count = struct.unpack_from("<HH", body, 0)
    expected_bytes = (count * 2 + 7) // 8
    if len(body) - 4 < expected_bytes:
        raise MessageParseError(
            f"SENSOR_ALARMS: need {expected_bytes} status bytes for {count} points, "
            f"got {len(body) - 4}"
        )
    payload = body[4 : 4 + expected_bytes]
    states = _unpack_two_bit_states(payload, count) if count else ()
    return SensorAlarmsMessage(
        device_address=addr,
        point_count=count,
        states=states,
    )


def parse_version(body: bytes) -> VersionMessage:
    _require(body, 4, "VERSION")
    return VersionMessage(
        major=body[0],
        minor=body[1],
        revision=body[2],
        build=body[3],
    )


def parse_db_version(body: bytes) -> DatabaseVersionMessage:
    _require(body, 4, "DB_VERSION")
    addr, ver = struct.unpack_from("<HH", body, 0)
    return DatabaseVersionMessage(device_address=addr, db_version=ver)


# ── Dispatch table ───────────────────────────────────────────────────────────

_PARSERS = {
    MessageType.NULL:          parse_null,
    MessageType.LOOPBACK:      parse_loopback,
    MessageType.DEVC_TYPE:     parse_devc_type,
    MessageType.COMM_STAT:     parse_comm_stat,
    MessageType.DIAG_ALARM:    parse_diag_alarm,
    MessageType.DIAG_ALARMS:   parse_diag_alarms,
    MessageType.SENSOR_ALARM:  parse_sensor_alarm,
    MessageType.SENSOR_ALARMS: parse_sensor_alarms,
    MessageType.VERSION:       parse_version,
    MessageType.DB_VERSION:    parse_db_version,
}


def parse(msg_type: int, body: bytes):
    """Dispatch to the correct parser for *msg_type*.

    Returns ``None`` for message types this build does not implement — the
    caller is expected to log and ignore. The dispatch table is intentionally
    open (add a new entry to support a new message; existing code stays put).
    """
    parser = _PARSERS.get(msg_type)
    if parser is None:
        return None
    return parser(body)
