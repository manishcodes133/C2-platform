"""
NMI protocol constants.

Reference: Senstar "Network Manager Interface" application note
00DA0209-001, Rev AH (June 2024).

Framing (little-endian, 5-byte header):
    Byte 0   : 0xE0        (constant)
    Byte 1   : 0x31        (constant)
    Bytes 2-3: length (u16, LE) — number of bytes from message-type byte
               (byte 4) through the end of the body, inclusive.
    Byte 4   : message type
    Byte 5.. : body (length - 1 bytes)

Total frame size on the wire = 4 + length.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

# ── Framing ───────────────────────────────────────────────────────────────────
HEADER_MAGIC: Final[bytes] = b"\xe0\x31"
HEADER_SIZE: Final[int] = 5          # magic(2) + length(2) + message type(1)


# ── Message types ─────────────────────────────────────────────────────────────
class MessageType:
    """NMI message-type opcodes (spec § "NMI message summary")."""

    NULL          = 0x00   # NM_MT_NULL          — heartbeat
    LOOPBACK      = 0x01   # NM_MT_LOOPBACK      — connection check
    DEVC_TYPE     = 0x02   # NM_MT_DEVC_TYPE     — device identity
    COMM_STAT     = 0x03   # NM_MT_COMM_STAT     — communication status
    DIAG_ALARM    = 0x04   # NM_MT_DIAG_ALARM    — single diag alarm state change
    DIAG_ALARMS   = 0x05   # NM_MT_DIAG_ALARMS   — bitmap of diag alarms
    SENSOR_ALARM  = 0x06   # NM_MT_SENSOR_ALARM  — single sensor alarm state change
    SENSOR_ALARMS = 0x07   # NM_MT_SENSOR_ALARMS — bitmap of sensor alarms
    DEVC_SMRY     = 0x13   # NM_MT_DEVC_SMRY     — device summary status
    SENSOR_TRBL   = 0x14   # NM_MT_SENSOR_TRBL   — sensor trouble points
    SENSOR_INUSE  = 0x16   # NM_MT_SENSOR_INUSE  — sensor points in use (22)
    SMRY_INUSE    = 0x17   # NM_MT_SMRY_INUSE    — summary points in use (23)
    VERSION       = 0x18   # NM_MT_VERSION       — NM software version
    CONTROL_INUSE = 0x19   # NM_MT_CONTROL_INUSE — control points in use (25)
    DB_VERSION    = 0x1E   # NM_MT_DB_VERSION    — device database version
    
    # Description constants
    DESC          = 0x12   # NM_MT_DESC          — point descriptions (18)

NM_NO_DEVC: Final[int] = -1

# ── Device type catalog ───────────────────────────────────────────────────────
@dataclass(frozen=True)
class DeviceInfo:
    """Static metadata for a Senstar device type code."""

    code: int
    family: str            # network family: silver, fiberpatrol, sennet, sentrax, ...
    model: str             # marketing / model name shown in the UI


# The catalog is intentionally scoped to the device types PIDS is expected to
# encounter in production. Anything not in this map is still parsed and
# stored — the model name simply falls back to a hex identifier.
DEVICE_CATALOG: Final[dict[int, DeviceInfo]] = {
    # ── Silver Network (spec § "Silver point assignments") ────────────────
    0x201: DeviceInfo(0x201, "silver",       "OmniTrax"),
    0x203: DeviceInfo(0x203, "silver",       "XField"),
    0x204: DeviceInfo(0x204, "silver",       "16I/16O"),
    0x206: DeviceInfo(0x206, "silver",       "MPS-4100"),
    0x207: DeviceInfo(0x207, "silver",       "FlexPS"),
    0x208: DeviceInfo(0x208, "silver",       "UltraWave"),
    0x209: DeviceInfo(0x209, "silver",       "UltraLink I/O"),
    0x20A: DeviceInfo(0x20A, "silver",       "XField LT"),
    0x20B: DeviceInfo(0x20B, "silver",       "FlexZone-20"),
    0x20D: DeviceInfo(0x20D, "silver",       "FlexZone-4"),
    0x20E: DeviceInfo(0x20E, "silver",       "Audio MUX"),
    0x20F: DeviceInfo(0x20F, "silver",       "FlexZone-60"),
    0x210: DeviceInfo(0x210, "silver",       "rBOX510"),
    0x211: DeviceInfo(0x211, "silver",       "Alarm Logic Engine"),
    0x212: DeviceInfo(0x212, "silver",       "LM100"),
    0x213: DeviceInfo(0x213, "silver",       "FiberPatrol FP400"),
    0x214: DeviceInfo(0x214, "silver",       "BR100"),
    0x215: DeviceInfo(0x215, "silver",       "E5000"),

    # ── FiberPatrol (spec § "FiberPatrol point assignments") ─────────────
    0x700: DeviceInfo(0x700, "fiberpatrol",  "FiberPatrol SU"),
    0x701: DeviceInfo(0x701, "fiberpatrol",  "FiberPatrol RSU"),

    # ── Sennet (spec § "Sennet point assignments") ───────────────────────
    0x100: DeviceInfo(0x100, "sennet",       "Sennet TU"),
    0x101: DeviceInfo(0x101, "sennet",       "Sennet LTU"),
    0x103: DeviceInfo(0x103, "sennet",       "Perimitrax SM"),
    0x105: DeviceInfo(0x105, "sennet",       "IntelliFlex"),
    0x106: DeviceInfo(0x106, "sennet",       "Network Controller"),

    # ── Sentrax (spec § "Sentrax point assignments") ─────────────────────
    0x500: DeviceInfo(0x500, "sentrax",      "Sentrax CM"),
    0x501: DeviceInfo(0x501, "sentrax",      "Sentrax LTM"),

    # ── Address 0 in any network is the Network Controller ──────────────
    0x000: DeviceInfo(0x000, "controller",   "Network Controller"),
}


# Kebab/upper aliases used by the frontend filter chips
DEVICE_TYPES: Final[tuple[str, ...]] = tuple(sorted({d.model for d in DEVICE_CATALOG.values()}))


def device_family(code: int) -> str:
    info = DEVICE_CATALOG.get(code)
    return info.family if info else "unknown"


def device_display_name(code: int) -> str:
    info = DEVICE_CATALOG.get(code)
    return info.model if info else f"Device 0x{code:04X}"
