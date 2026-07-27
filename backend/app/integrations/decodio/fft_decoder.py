"""
DECODIO-RED FFT Payload Decoder

Handles payload length validation, 4-byte uncompressed size header extraction,
and zlib decompression with raw fallback.
"""

import logging
import struct
import zlib

logger = logging.getLogger(__name__)


def decode_payload(payload: bytes) -> bytes:
    """
    Extract expected uncompressed size prefix and decompress FFT payload.

    Args:
        payload: Raw payload bytes starting after the 56-byte header.

    Returns:
        Decompressed or raw byte array representing int8 FFT bins.

    Raises:
        ValueError: If payload length is less than the 4-byte header threshold.
    """
    if len(payload) < 4:
        raise ValueError(f"FFT payload ({len(payload)} bytes) is smaller than required 4-byte header threshold")

    expected_size = struct.unpack_from("<I", payload, 0)[0]
    compressed = payload[4:]

    try:
        decoded = zlib.decompress(compressed)
        logger.debug("Decodio FFT payload decompressed via zlib: expected=%d bytes, actual=%d bytes", expected_size, len(decoded))
        if expected_size > 0 and len(decoded) != expected_size:
            logger.warning("Decodio FFT decompressed size mismatch: expected %d bytes, got %d bytes", expected_size, len(decoded))
    except zlib.error as exc:
        decoded = compressed
        logger.debug("Decodio FFT payload not compressed (zlib error: %s). Raw size: %d bytes", exc, len(decoded))

    return decoded
