"""
Client → NM outbound query builders.

Every function returns a ready-to-send NMI frame. Byte layouts are taken
directly from the Client Query examples in 00DA0209-001.
"""

from __future__ import annotations

import struct

from .codec import encode
from .constants import MessageType


# All-devices sentinel: -1 as a signed 16-bit int (spec § DEVC_TYPE / COMM_STAT).
_ALL_DEVICES = b"\xff\xff"


def null() -> bytes:
    """NM_MT_NULL — connection keep-alive (no reply required)."""
    return encode(MessageType.NULL)


def loopback(byte1: int, byte2: int) -> bytes:
    """NM_MT_LOOPBACK — heartbeat with 2 arbitrary bytes."""
    if not (0 <= byte1 <= 0xFF and 0 <= byte2 <= 0xFF):
        raise ValueError("loopback bytes must be 0..255")
    return encode(MessageType.LOOPBACK, bytes([byte1, byte2]))


def request_version() -> bytes:
    """NM_MT_VERSION — NM software version."""
    return encode(MessageType.VERSION)


def request_devc_type(device_address: int | None = None) -> bytes:
    """NM_MT_DEVC_TYPE query.

    ``device_address=None`` requests the identity of *all* devices (-1 in the
    query field); an integer requests a specific device.
    """
    body = _ALL_DEVICES if device_address is None else struct.pack("<H", device_address)
    return encode(MessageType.DEVC_TYPE, body)


def request_comm_stat(device_address: int | None = None) -> bytes:
    """NM_MT_COMM_STAT — comm status for one device or -1 for all."""
    body = _ALL_DEVICES if device_address is None else struct.pack("<H", device_address)
    return encode(MessageType.COMM_STAT, body)


def request_diag_alarms(device_address: int) -> bytes:
    """NM_MT_DIAG_ALARMS — all diagnostic points on a device."""
    return encode(MessageType.DIAG_ALARMS, struct.pack("<H", device_address))


def request_sensor_alarms(device_address: int) -> bytes:
    """NM_MT_SENSOR_ALARMS — all sensor points on a device."""
    return encode(MessageType.SENSOR_ALARMS, struct.pack("<H", device_address))


def request_db_version(device_address: int) -> bytes:
    """NM_MT_DB_VERSION — database version for a device."""
    return encode(MessageType.DB_VERSION, struct.pack("<H", device_address))


def request_sensor_inuse(device_address: int) -> bytes:
    """NM_MT_SENSOR_INUSE — point capabilities for a device."""
    return encode(MessageType.SENSOR_INUSE, struct.pack("<H", device_address))


def request_control_inuse(device_address: int) -> bytes:
    """NM_MT_CONTROL_INUSE — point capabilities for a device."""
    return encode(MessageType.CONTROL_INUSE, struct.pack("<H", device_address))


def request_smry_inuse(device_address: int) -> bytes:
    """NM_MT_SMRY_INUSE — point capabilities for a device."""
    return encode(MessageType.SMRY_INUSE, struct.pack("<H", device_address))
