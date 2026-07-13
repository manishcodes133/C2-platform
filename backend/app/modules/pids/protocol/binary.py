"""
Protocol binary utilities for the NM client.
Contains helpers for little-endian decoding, bit manipulation, and validation.
"""
from __future__ import annotations

import struct
from typing import Any


class MessageParseError(Exception):
    """Raised when a message body is malformed or too short."""
    pass


def validate_length(body: bytes, minimum: int, name: str) -> None:
    if len(body) < minimum:
        raise MessageParseError(f"{name}: need \u2265 {minimum} bytes, got {len(body)}")


def ensure_remaining(body: bytes, offset: int, needed: int, name: str) -> None:
    remaining = len(body) - offset
    if remaining < needed:
        raise MessageParseError(
            f"{name}: need {needed} bytes at offset {offset}, but only {remaining} remaining"
        )


def read_uint8(body: bytes, offset: int) -> int:
    ensure_remaining(body, offset, 1, "read_uint8")
    return body[offset]


def read_uint16_le(body: bytes, offset: int) -> int:
    ensure_remaining(body, offset, 2, "read_uint16_le")
    return struct.unpack_from("<H", body, offset)[0]


def read_int16_le(body: bytes, offset: int) -> int:
    ensure_remaining(body, offset, 2, "read_int16_le")
    return struct.unpack_from("<h", body, offset)[0]


def read_uint32_le(body: bytes, offset: int) -> int:
    ensure_remaining(body, offset, 4, "read_uint32_le")
    return struct.unpack_from("<I", body, offset)[0]


def read_float32_le(body: bytes, offset: int) -> float:
    ensure_remaining(body, offset, 4, "read_float32_le")
    return struct.unpack_from("<f", body, offset)[0]


def read_bytes(body: bytes, offset: int, length: int) -> bytes:
    ensure_remaining(body, offset, length, "read_bytes")
    return body[offset : offset + length]


def check_bit(value: int, bit_index: int) -> bool:
    """Check if the bit at bit_index (0-indexed, LSB=0) is set."""
    return bool(value & (1 << bit_index))


def decode_bitfield(value: int, bit_count: int) -> tuple[bool, ...]:
    """Decode an integer into a tuple of booleans (LSB first)."""
    return tuple(check_bit(value, i) for i in range(bit_count))


from dataclasses import dataclass
from typing import Iterator

@dataclass(frozen=True)
class PointCapability:
    point_index: int
    in_use: bool
    alarm_defined: bool = False
    supervision_defined: bool = False
    pre_alarm_defined: bool = False


def decode_point_capabilities(
    body: bytes, 
    offset: int, 
    count: int, 
    bits_per_point: int = 4
) -> Iterator[PointCapability]:
    """
    Decodes a packed bitmap array of point capabilities.
    Supported modes:
      - 4 bits/point (SENSOR_INUSE): 2 points per byte.
      - 1 bit/point (CONTROL_INUSE): 8 points per byte.
    """
    import math
    if bits_per_point not in (1, 4):
        raise ValueError("Only 1 and 4 bits_per_point are supported.")
        
    points_per_byte = 8 // bits_per_point
    required_bytes = math.ceil(count / points_per_byte)
    ensure_remaining(body, offset, required_bytes, "decode_point_capabilities")
    
    for i in range(count):
        byte_idx = offset + (i // points_per_byte)
        val = body[byte_idx]
        
        if bits_per_point == 4:
            if i % 2 == 0:
                alarm = check_bit(val, 0)
                supervision = check_bit(val, 1)
                pre_alarm = check_bit(val, 2)
                in_use = check_bit(val, 3)
            else:
                alarm = check_bit(val, 4)
                supervision = check_bit(val, 5)
                pre_alarm = check_bit(val, 6)
                in_use = check_bit(val, 7)
                
            yield PointCapability(
                point_index=i + 1,
                in_use=in_use,
                alarm_defined=alarm,
                supervision_defined=supervision,
                pre_alarm_defined=pre_alarm,
            )
        elif bits_per_point == 1:
            bit_idx = i % 8
            in_use = check_bit(val, bit_idx)
            yield PointCapability(
                point_index=i + 1,
                in_use=in_use,
                alarm_defined=False,
                supervision_defined=False,
                pre_alarm_defined=False,
            )


def hex_dump(data: bytes) -> str:
    """Format bytes into a readable hex string (e.g. '03 01 00 00 00')."""
    return " ".join(f"{b:02X}" for b in data)


# --- Debug Logging Framework ---

def log_protocol_field(field_name: str, raw_bytes: bytes, interpreted_val: Any, meaning: str = "") -> None:
    """
    Centralized protocol logging helper.
    """
    hex_str = hex_dump(raw_bytes)
    
    # Optional Little Endian context for display if multiple bytes
    le_hex = hex_dump(raw_bytes[::-1]) if len(raw_bytes) > 1 else hex_str
    
    msg = (
        f"================================================\n"
        f"Field Name: {field_name}\n"
        f"Raw Hex: {hex_str}\n"
        f"Little Endian: {le_hex}\n"
        f"Parsed Value: {interpreted_val}\n"
        f"Meaning: {meaning}\n"
        f"================================================"
    )
    print(msg)
