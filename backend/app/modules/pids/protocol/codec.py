"""
NMI wire framing.

Provides pure encode/decode of the 5-byte header defined by
00DA0209-001 § "Conventions" and a stream-safe frame extractor.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

from .constants import HEADER_MAGIC, HEADER_SIZE


class FramingError(Exception):
    """Raised on unrecoverable frame corruption (bad magic, impossible length)."""


@dataclass(frozen=True)
class NMIFrame:
    """A decoded NMI frame."""

    msg_type: int
    body: bytes           # zero or more bytes (may be empty)
    raw_frame: bytes = b""

    @property
    def size(self) -> int:
        """Total on-wire size of this frame (magic + length + type + body)."""
        return HEADER_SIZE + len(self.body)


def encode(msg_type: int, body: bytes = b"") -> bytes:
    """Build a raw NMI frame ready for the socket.

    The length field covers message-type + body (per spec).
    """
    if not (0 <= msg_type <= 0xFF):
        raise ValueError(f"msg_type out of range: {msg_type}")
    length = 1 + len(body)
    if length > 0xFFFF:
        raise ValueError(f"body too large: {len(body)} bytes")
    return HEADER_MAGIC + struct.pack("<H", length) + bytes([msg_type]) + body


def try_decode_one(buffer: bytes) -> tuple[NMIFrame | None, int]:
    """Try to extract one frame from the head of *buffer*.

    Returns ``(frame_or_none, bytes_consumed)``. When the buffer does not yet
    contain a complete frame, returns ``(None, 0)``. Callers should keep the
    remainder for the next read.

    Raises :class:`FramingError` if the header magic is corrupted; recovery
    is the caller's responsibility (typically: close and reconnect).
    """
    if len(buffer) < HEADER_SIZE:
        return None, 0

    if buffer[0:2] != HEADER_MAGIC:
        raise FramingError(
            f"bad NMI magic: {buffer[0]:02X} {buffer[1]:02X} (expected E0 31)"
        )

    (length,) = struct.unpack_from("<H", buffer, 2)
    if length < 1:
        raise FramingError(f"NMI length field must be ≥ 1, got {length}")

    total = 4 + length     # magic(2) + length(2) + (type + body)
    if len(buffer) < total:
        return None, 0

    msg_type = buffer[4]
    body = bytes(buffer[HEADER_SIZE:total])
    raw_frame = bytes(buffer[:total])
    return NMIFrame(msg_type=msg_type, body=body, raw_frame=raw_frame), total
