"""
DECODIO-RED Wire Frame Codec

Handles line framing (b"\xFE\xFF" delimiter), JSON message encoding,
and safe message classification (UTF-8 JSON vs raw binary FFT envelopes).
"""

import json
import logging
import struct
from typing import Any, Dict, List

logger = logging.getLogger(__name__)

DELIMITER = b"\xFE\xFF"


class DecodioFramer:
    def __init__(self) -> None:
        self._buffer = bytearray()

    def feed(self, chunk: bytes) -> List[bytes]:
        self._buffer.extend(chunk)
        frames: List[bytes] = []

        while True:
            if len(self._buffer) < 4:
                break

            # 1. Length-prefixed framing for Decodio binary FFT packets (offset 4 header_length == 56)
            if len(self._buffer) >= 8:
                hdr_len = struct.unpack_from("<I", self._buffer, 4)[0]
                if hdr_len == 56:
                    pkt_len = struct.unpack_from("<I", self._buffer, 0)[0]
                    if 56 <= pkt_len <= 10_000_000:
                        if len(self._buffer) < pkt_len:
                            break  # Wait until complete binary packet is available
                        frame = bytes(self._buffer[:pkt_len])
                        del self._buffer[:pkt_len]
                        frames.append(frame)
                        continue

            # 2. Delimiter scanning fallback for JSON control messages (\xFE\xFF, \n, \r, \xFE)
            pos_fe_ff = self._buffer.find(b"\xFE\xFF")
            pos_nl = self._buffer.find(b"\n")
            pos_cr = self._buffer.find(b"\r")
            pos_fe = self._buffer.find(b"\xFE")

            candidates = []
            if pos_fe_ff >= 0:
                candidates.append((pos_fe_ff, 2))
            if pos_nl >= 0:
                candidates.append((pos_nl, 1))
            if pos_cr >= 0:
                candidates.append((pos_cr, 1))
            if pos_fe >= 0:
                candidates.append((pos_fe, 1))

            if candidates:
                candidates.sort(key=lambda x: x[0])
                idx, delimiter_len = candidates[0]

                if idx == len(self._buffer) - 1 and self._buffer[idx] == 0xFE:
                    break

                frame = bytes(self._buffer[:idx])
                del self._buffer[: idx + delimiter_len]
                if frame and frame.strip():
                    frames.append(frame)
                continue

            # 3. Raw JSON object decoding fallback (e.g. concatenated {"command": ...})
            try:
                text = self._buffer.decode("utf-8", errors="ignore").lstrip()
                if text.startswith("{"):
                    decoder = json.JSONDecoder()
                    obj, end = decoder.raw_decode(text)
                    json_str = text[:end]
                    frame = json_str.encode("utf-8")
                    frames.append(frame)
                    raw_bytes_len = len(json_str.encode("utf-8"))
                    leading_spaces = len(self._buffer) - len(self._buffer.lstrip())
                    del self._buffer[: leading_spaces + raw_bytes_len]
                    continue
            except Exception:
                pass

            break

        return frames


def encode_message(payload: Dict[str, Any]) -> bytes:
    """
    Encode outbound command payload dictionary into JSON byte frame.
    """
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8") + DELIMITER


def decode_message(frame: bytes) -> Dict[str, Any]:
    """
    Decode inbound frame bytes.
    - If valid UTF-8 JSON: returns parsed dictionary (preserves backward compatibility).
    - If non-JSON binary data: returns structured binary envelope containing raw_bytes.
    """
    try:
        text = frame.decode("utf-8")
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
        return {
            "packet_type": "json_primitive",
            "packet_format": "json",
            "data": parsed,
        }
    except (UnicodeDecodeError, json.JSONDecodeError):
        logger.info("Binary packet received (%d bytes), binary envelope created", len(frame))
        return {
            "packet_type": "fft",
            "packet_format": "binary",
            "raw_bytes": frame,
        }