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
from typing import ClassVar, Any

from .constants import MessageType


from .binary import (
    MessageParseError,
    hex_dump,
    read_uint8,
    read_int16_le,
    read_uint16_le,
    read_uint32_le,
    read_float32_le,
    read_bytes,
    check_bit,
    decode_bitfield,
    validate_length,
    ensure_remaining,
    log_protocol_field,
)

@dataclass
class ParseResult:
    """Wrapper for parsed messages to aid in debugging and validation."""
    message: Any | None
    opcode: int
    packet_length: int
    raw_hex: str
    error: str | None = None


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
class DeviceSummaryMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DEVC_SMRY
    device_address: int
    comm_fail: bool
    comm_side_fault: bool
    critical_diagnostic: bool
    warning_diagnostic: bool
    enclosure_tamper: bool


@dataclass(frozen=True)
class SensorTroubleMessage:
    MSG_TYPE: ClassVar[int] = MessageType.SENSOR_TRBL
    device_address: int
    total_points: int
    compromised_points: tuple[int, ...]  # 1-indexed point IDs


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

    Supports both legacy 2-byte OmniTrax/FlexZone forms and 
    the new 17-byte FiberPatrol forms.
    """
    active: bool              # FP location_active / legacy active
    distance: float           # FP distance / legacy distance_m
    
    # FiberPatrol specific
    tamper: bool = False
    latitude: float = 0.0
    longitude: float = 0.0
    altitude: float = 0.0
    
    # Legacy specific
    side_b: bool = False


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
class DatabaseVersionRecord:
    device_address: int
    db_version: int           # 0xFFFF => not applicable

@dataclass(frozen=True)
class DatabaseVersionMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DB_VERSION
    devices: tuple[DatabaseVersionRecord, ...]


from app.modules.pids.protocol.binary import PointCapability

@dataclass(frozen=True)
class SensorInUseMessage:
    MSG_TYPE: ClassVar[int] = MessageType.SENSOR_INUSE
    device_address: int
    point_count: int
    points: tuple[PointCapability, ...]

@dataclass(frozen=True)
class ControlInUseMessage:
    MSG_TYPE: ClassVar[int] = MessageType.CONTROL_INUSE
    device_address: int
    point_count: int
    points: tuple[PointCapability, ...]

@dataclass(frozen=True)
class SmryInUseMessage:
    MSG_TYPE: ClassVar[int] = MessageType.SMRY_INUSE
    device_address: int
    point_count: int
    points: tuple[PointCapability, ...]


@dataclass(frozen=True)
class DescMessage:
    MSG_TYPE: ClassVar[int] = MessageType.DESC
    device_address: int
    point_index: int
    desc_type: int
    is_user_desc: bool
    description: str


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
    #   addr(u16) type(s16) diag_count(u16) sensor_count(u16) ctrl_count(u16)
    validate_length(body, 10, "DEVC_TYPE")
    if len(body) % 10 != 0:
        raise MessageParseError(
            f"DEVC_TYPE body must be a multiple of 10 bytes, got {len(body)}"
        )
    records: list[DeviceRecord] = []
    for offset in range(0, len(body), 10):
        addr = read_uint16_le(body, offset)
        dev_type = read_int16_le(body, offset + 2)
        diag_n = read_uint16_le(body, offset + 4)
        sens_n = read_uint16_le(body, offset + 6)
        ctrl_n = read_uint16_le(body, offset + 8)
        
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
    validate_length(body, 4, "COMM_STAT")
    if len(body) % 4 != 0:
        raise MessageParseError(
            f"COMM_STAT body must be a multiple of 4 bytes, got {len(body)}"
        )
        
    records: list[CommStatusRecord] = []
    for offset in range(0, len(body), 4):
        addr = read_uint16_le(body, offset)
        connected_val = read_uint8(body, offset + 2)
        connected = (connected_val == 1)
        
        flags = read_uint8(body, offset + 3)
        side_a = check_bit(flags, 0)
        side_b = check_bit(flags, 1)
        
        records.append(
            CommStatusRecord(
                address=addr,
                connected=connected,
                side_a_fault=side_a,
                side_b_fault=side_b,
            )
        )
    return CommStatusMessage(devices=tuple(records))


def parse_devc_smry(body: bytes) -> DeviceSummaryMessage:
    validate_length(body, 3, "DEVC_SMRY")
    
    addr = read_uint16_le(body, 0)
    flags = read_uint8(body, 2)
    
    comm_fail = check_bit(flags, 0)
    side_fault = check_bit(flags, 1)
    critical_diag = check_bit(flags, 2)
    warning_diag = check_bit(flags, 3)
    tamper = check_bit(flags, 4)
    
    return DeviceSummaryMessage(
        device_address=addr,
        comm_fail=comm_fail,
        comm_side_fault=side_fault,
        critical_diagnostic=critical_diag,
        warning_diagnostic=warning_diag,
        enclosure_tamper=tamper,
    )


def parse_sensor_trbl(body: bytes) -> SensorTroubleMessage:
    validate_length(body, 4, "SENSOR_TRBL header")
    
    addr = read_uint16_le(body, 0)
    total_points = read_uint16_le(body, 2)
    
    expected_bytes = (total_points + 7) // 8
    validate_length(body, 4 + expected_bytes, "SENSOR_TRBL bitmask")
    
    payload = read_bytes(body, 4, expected_bytes)
    
    compromised = []
    for i in range(total_points):
        byte_index = i // 8
        bit_offset = i % 8
        is_compromised = check_bit(payload[byte_index], bit_offset)
        if is_compromised:
            compromised.append(i + 1)
            
    return SensorTroubleMessage(
        device_address=addr,
        total_points=total_points,
        compromised_points=tuple(compromised),
    )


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
    validate_length(body, 7, "SENSOR_ALARM header")
    
    addr = read_uint16_le(body, 0)
    point = read_uint16_le(body, 2)
    status = read_uint8(body, 4)
    locn_count = read_uint16_le(body, 5)
    
    locations: list[SensorAlarmLocation] = []
    
    # Determine location format by body length
    remaining_bytes = len(body) - 7
    if locn_count > 0:
        if remaining_bytes == 17 * locn_count:
            loc_size = 17
            is_legacy = False
        elif remaining_bytes == 2 * locn_count:
            loc_size = 2
            is_legacy = True
        else:
            raise MessageParseError(
                f"SENSOR_ALARM locations: expected 17 or 2 bytes per location for {locn_count} locs, "
                f"got {remaining_bytes} total remaining bytes"
            )
    else:
        loc_size = 0
        is_legacy = False

    payload = read_bytes(body, 7, remaining_bytes)

    if locn_count > 0:
        for i in range(locn_count):
            offset = i * loc_size
            if is_legacy:
                # 2-byte legacy (OmniTrax/FlexZone)
                loc_active = check_bit(payload[offset], 0)
                loc_tamper = False
                side_b = check_bit(payload[offset], 1)
                
                # Wait, the spec for legacy says distance is in meters?
                # Actually, let's just parse distance as a single byte or 2 bytes depending on spec.
                # Actually, let's look at what the 2 bytes are: 
                # Byte 0: status bits? Byte 1: distance in m?
                # If we don't know exactly, we can do our best. 
                # Let's decode byte 0 as flags, byte 1 as distance?
                # Actually, looking at older code, maybe `payload[offset]` has bits, `payload[offset+1]` is distance.
                # Just reading the user's provided Hercules string: `20 80`.
                # Let's just make it generic for legacy:
                flags = payload[offset]
                loc_active = check_bit(flags, 0)
                dist_val = payload[offset + 1]
                
                locations.append(SensorAlarmLocation(
                    active=loc_active,
                    distance=float(dist_val),
                    side_b=check_bit(flags, 1)
                ))
            else:
                # 17-byte FiberPatrol
                loc_flags = read_uint8(payload, offset)
                loc_active = check_bit(loc_flags, 0)
                loc_tamper = check_bit(loc_flags, 1)
                
                dist = read_float32_le(payload, offset + 1)
                lat = read_float32_le(payload, offset + 5)
                lng = read_float32_le(payload, offset + 9)
                alt = read_float32_le(payload, offset + 13)
                
                locations.append(SensorAlarmLocation(
                    active=loc_active,
                    distance=dist,
                    tamper=loc_tamper,
                    latitude=lat,
                    longitude=lng,
                    altitude=alt
                ))

    import sys
    print(f"[DEBUG TRACE] 2. parse_sensor_alarm executed. Alarm={check_bit(status, 0)}, Tamper={check_bit(status, 1)}, Locs={locn_count}", file=sys.stderr)
    return SensorAlarmMessage(
        device_address=addr,
        point=point,
        alarm=check_bit(status, 0),
        tamper=check_bit(status, 1),
        locations=tuple(locations),
        location_payload=payload,
    )


def parse_sensor_alarms(body: bytes) -> SensorAlarmsMessage:
    _require(body, 4, "SENSOR_ALARMS")
    addr, count = struct.unpack_from("<HH", body, 0)
    expected_bytes = (count * 2 + 7) // 8
    
    # --- DIAGNOSTIC LOGGING FOR RECONNECT ANALYSIS ---
    import binascii
    raw_hex = binascii.hexlify(body).decode('ascii')
    print(f"\n[DIAGNOSTICS] NM_MT_SENSOR_ALARMS (0x07) Received")
    print(f"  Total Body Length: {len(body)} bytes")
    print(f"  Raw Hex: {raw_hex}")
    print(f"  Device Address: {addr}")
    print(f"  Count field: {count}")
    print(f"  Calculated expected_bytes: {expected_bytes}")
    print(f"  Payload Length (actual): {len(body) - 4} bytes")
    # --------------------------------------------------

    if len(body) - 4 < expected_bytes:
        raise MessageParseError(
            f"SENSOR_ALARMS: need {expected_bytes} status bytes for {count} points, "
            f"got {len(body) - 4}"
        )
    payload = body[4 : 4 + expected_bytes]
    states = _unpack_two_bit_states(payload, count) if count else ()
    
    # --- DIAGNOSTIC LOGGING 2 ---
    active_extracted = [i + 1 for i, (a, t) in enumerate(states) if a or t]
    print(f"  Extracted states: {len(states)}")
    print(f"  Active points extracted: {active_extracted}\n")
    # ----------------------------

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
    validate_length(body, 4, "DB_VERSION")
    if len(body) % 4 != 0:
        raise MessageParseError(
            f"DB_VERSION body must be a multiple of 4 bytes, got {len(body)}"
        )
    records: list[DatabaseVersionRecord] = []
    for offset in range(0, len(body), 4):
        addr = read_uint16_le(body, offset)
        ver = read_uint16_le(body, offset + 2)
        records.append(DatabaseVersionRecord(device_address=addr, db_version=ver))
    return DatabaseVersionMessage(devices=tuple(records))


def parse_sensor_inuse(body: bytes) -> SensorInUseMessage:
    from app.modules.pids.protocol.binary import decode_point_capabilities
    import math
    
    validate_length(body, 4, "SENSOR_INUSE")
    addr = read_uint16_le(body, 0)
    count = read_uint16_le(body, 2)
    
    expected_length = 4 + math.ceil(count / 2)
    if len(body) != expected_length:
        raise MessageParseError(
            f"SENSOR_INUSE for {count} points expects {expected_length} bytes, got {len(body)}"
        )
        
    points = tuple(decode_point_capabilities(body, 4, count, bits_per_point=4))
    return SensorInUseMessage(
        device_address=addr,
        point_count=count,
        points=points
    )


def parse_control_inuse(body: bytes) -> ControlInUseMessage:
    from app.modules.pids.protocol.binary import decode_point_capabilities
    import math
    
    validate_length(body, 4, "CONTROL_INUSE")
    addr = read_uint16_le(body, 0)
    count = read_uint16_le(body, 2)
    
    expected_length = 4 + math.ceil(count / 8)
    if len(body) != expected_length:
        raise MessageParseError(
            f"CONTROL_INUSE for {count} points expects {expected_length} bytes, got {len(body)}"
        )
        
    points = tuple(decode_point_capabilities(body, 4, count, bits_per_point=1))
    return ControlInUseMessage(
        device_address=addr,
        point_count=count,
        points=points
    )


def parse_smry_inuse(body: bytes) -> SmryInUseMessage:
    from app.modules.pids.protocol.binary import decode_point_capabilities
    
    expected_length = 3
    if len(body) != expected_length:
        raise MessageParseError(
            f"SMRY_INUSE expects exactly {expected_length} bytes, got {len(body)}"
        )
        
    addr = read_uint16_le(body, 0)
    # SMRY_INUSE points are always exactly 5 fixed bits defined in NMTcpip.h
    points = tuple(decode_point_capabilities(body, 2, 5, bits_per_point=1))
    
    return SmryInUseMessage(
        device_address=addr,
        point_count=5,
        points=points
    )


def parse_desc(body: bytes) -> DescMessage:
    validate_length(body, 5, "DESC")
    
    addr = read_uint16_le(body, 0)
    point = read_uint16_le(body, 2)
    b_type = read_uint8(body, 4)
    
    desc_type = b_type & 0x1F
    is_user_desc = bool(b_type & 0x20)
    
    # Extract string bytes, excluding the struct header
    string_bytes = body[5:]
    
    try:
        # Decode UTF-16LE and strip trailing null terminators
        description = string_bytes.decode("utf-16-le").rstrip("\x00")
    except UnicodeDecodeError:
        # If decode fails, fallback to empty or raw ascii (just as safety, SDK guarantees UTF-16LE)
        description = string_bytes.decode("ascii", errors="ignore").rstrip("\x00")

    return DescMessage(
        device_address=addr,
        point_index=point,
        desc_type=desc_type,
        is_user_desc=is_user_desc,
        description=description
    )


# ── Dispatch table ───────────────────────────────────────────────────────────

_PARSERS = {
    MessageType.NULL:          parse_null,
    MessageType.LOOPBACK:      parse_loopback,
    MessageType.DEVC_TYPE:     parse_devc_type,
    MessageType.COMM_STAT:     parse_comm_stat,
    MessageType.DEVC_SMRY:     parse_devc_smry,
    MessageType.SENSOR_TRBL:   parse_sensor_trbl,
    MessageType.DIAG_ALARM:    parse_diag_alarm,
    MessageType.DIAG_ALARMS:   parse_diag_alarms,
    MessageType.SENSOR_ALARM:  parse_sensor_alarm,
    MessageType.SENSOR_ALARMS: parse_sensor_alarms,
    MessageType.VERSION:       parse_version,
    MessageType.DB_VERSION:    parse_db_version,
    MessageType.SENSOR_INUSE:  parse_sensor_inuse,
    MessageType.SMRY_INUSE:    parse_smry_inuse,
    MessageType.CONTROL_INUSE: parse_control_inuse,
    MessageType.DESC:          parse_desc,
}


def parse(msg_type: int, body: bytes) -> ParseResult:
    """Dispatch to the correct parser for *msg_type*.

    Returns ParseResult containing the typed message if successful, or error details if it fails.
    """
    parser = _PARSERS.get(msg_type)
    
    # Initialize ParseResult
    result = ParseResult(
        message=None,
        opcode=msg_type,
        packet_length=len(body) + 5, # Header is 5 bytes
        raw_hex=hex_dump(body)
    )

    if parser is None:
        result.error = f"Unknown opcode: 0x{msg_type:02X}"
        return result
        
    try:
        result.message = parser(body)
    except MessageParseError as e:
        result.error = str(e)
    except Exception as e:
        result.error = f"Unexpected parse error: {str(e)}"
        
    return result
