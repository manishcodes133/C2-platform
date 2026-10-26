"""BWSENSING LEC315 digital compass driver (manual section 8).

Frame: 0x77 | length | address | command | data ... | checksum
length counts from the length byte to the checksum (inclusive);
checksum = (length + address + command + data) mod 256.
Answer command = request command | 0x80. Angles are packed BCD SXXX.YY.
"""

from __future__ import annotations

import logging
import math
import threading
import time
from collections import deque

import serial

logger = logging.getLogger(__name__)

HEADER = 0x77
CMD_READ_ALL = 0x04  # pitch, roll, heading
CMD_READ_HEADING = 0x03


def checksum(data: bytes) -> int:
    return sum(data) & 0xFF


def build_frame(cmd: int, addr: int = 0, data: bytes = b"") -> bytes:
    body = bytes([len(data) + 4, addr, cmd]) + data
    return bytes([HEADER]) + body + bytes([checksum(body)])


def _bcd(b: int) -> int:
    return (b >> 4) * 10 + (b & 0x0F)


def decode_angle(b: bytes) -> float:
    sign = -1.0 if (b[0] >> 4) else 1.0
    return sign * ((b[0] & 0x0F) * 100 + _bcd(b[1]) + _bcd(b[2]) / 100.0)


def circ_mean(angles: list[float]) -> float:
    s = sum(math.sin(math.radians(a)) for a in angles)
    c = sum(math.cos(math.radians(a)) for a in angles)
    return math.degrees(math.atan2(s, c)) % 360.0


class CompassReader:
    """Background reader: polls the compass at COMPASS_RATE_HZ and keeps a circular average."""

    def __init__(self, port: str, baud: int = 9600, addr: int = 0, rate_hz: float = 10.0,
                 avg_n: int = 10, stale_s: float = 1.5):
        self.port, self.baud, self.addr = port, baud, addr
        self.rate_hz, self.stale_s = rate_hz, stale_s
        self._ser: serial.Serial | None = None
        self._thread: threading.Thread | None = None
        self._running = threading.Event()
        self._lock = threading.Lock()
        self._headings: deque[float] = deque(maxlen=avg_n)
        self.heading: float | None = None
        self.pitch: float | None = None
        self.roll: float | None = None
        self.last_ok: float = 0.0
        self.heading_only = False

    def start(self) -> None:
        self._ser = serial.Serial(self.port, self.baud, bytesize=8, parity="N", stopbits=1, timeout=0.3)
        self._running.set()
        self._thread = threading.Thread(target=self._loop, name="apu-compass", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._running.clear()
        if self._thread:
            self._thread.join(timeout=1.0)
        if self._ser:
            try:
                self._ser.close()
            except Exception:  # noqa: BLE001
                pass
        self._ser = None

    def _read_frame(self) -> bytes | None:
        ser = self._ser
        assert ser is not None
        deadline = time.monotonic() + 0.3
        while time.monotonic() < deadline:
            b = ser.read(1)
            if not b:
                return None
            if b[0] == HEADER:
                break
        else:
            return None
        ln = ser.read(1)
        if not ln or ln[0] < 4:
            return None
        rest = ser.read(ln[0] - 1)
        body = ln + rest
        if len(body) != ln[0] or checksum(body[:-1]) != body[-1]:
            return None
        return body  # length, addr, cmd, data..., checksum

    def _query(self, cmd: int) -> bytes | None:
        assert self._ser is not None
        self._ser.reset_input_buffer()
        self._ser.write(build_frame(cmd, self.addr))
        body = self._read_frame()
        if body is None or body[2] != (cmd | 0x80):
            return None
        return body[3:-1]

    def _loop(self) -> None:
        fails = 0
        period = 1.0 / self.rate_hz
        while self._running.is_set():
            t0 = time.monotonic()
            try:
                if self.heading_only:
                    data = self._query(CMD_READ_HEADING)
                    vals = (None, None, decode_angle(data[0:3])) if data and len(data) >= 3 else None
                else:
                    data = self._query(CMD_READ_ALL)
                    vals = (decode_angle(data[0:3]), decode_angle(data[3:6]), decode_angle(data[6:9])) \
                        if data and len(data) >= 9 else None
            except (serial.SerialException, OSError) as exc:
                logger.debug("compass read failed: %s", exc)
                vals = None
            if vals is None:
                fails += 1
                if fails >= 3 and not self.heading_only:
                    self.heading_only = True
            else:
                fails = 0
                with self._lock:
                    self.pitch, self.roll = vals[0], vals[1]
                    self._headings.append(vals[2] % 360.0)
                    self.heading = circ_mean(list(self._headings))
                    self.last_ok = time.monotonic()
            time.sleep(max(0.0, period - (time.monotonic() - t0)))

    @property
    def live(self) -> bool:
        return self.last_ok > 0 and time.monotonic() - self.last_ok < self.stale_s

    def snapshot(self) -> dict:
        with self._lock:
            live = self.live
            return {
                "connected": True,
                "live": live,
                "port": self.port,
                "heading": round(self.heading, 2) if live and self.heading is not None else None,
                "pitch": self.pitch if live else None,
                "roll": self.roll if live else None,
            }
