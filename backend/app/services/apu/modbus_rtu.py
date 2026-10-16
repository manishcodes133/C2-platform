"""Minimal Modbus RTU master for the Moons' M54S drive.

Only the two function codes the APU needs are implemented:
0x03 (Read Holding Registers) and 0x10 (Write Multiple Registers).
Implemented directly on pyserial so the behaviour does not depend on the
pymodbus version installed.
"""

from __future__ import annotations

import logging
import struct
import threading

import serial

logger = logging.getLogger(__name__)


def crc16(data: bytes) -> int:
    crc = 0xFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def _with_crc(frame: bytes) -> bytes:
    return frame + struct.pack("<H", crc16(frame))


def build_read_frame(slave: int, addr: int, count: int) -> bytes:
    return _with_crc(struct.pack(">BBHH", slave, 0x03, addr, count))


def build_write_frame(slave: int, addr: int, values: list[int]) -> bytes:
    body = struct.pack(">BBHHB", slave, 0x10, addr, len(values), len(values) * 2)
    body += b"".join(struct.pack(">H", v & 0xFFFF) for v in values)
    return _with_crc(body)


class ModbusError(Exception):
    pass


class ModbusRTUClient:
    """Thread-safe: every transaction runs under one lock (one master on the bus)."""

    def __init__(self, port: str, baudrate: int, slave: int, timeout: float = 0.6):
        self.port = port
        self.baudrate = baudrate
        self.slave = slave
        self.timeout = timeout
        self._lock = threading.RLock()
        self._serial: serial.Serial | None = None

    @property
    def is_open(self) -> bool:
        return self._serial is not None and self._serial.is_open

    def open(self) -> None:
        with self._lock:
            self.close()
            self._serial = serial.Serial(
                port=self.port,
                baudrate=self.baudrate,
                bytesize=serial.EIGHTBITS,
                parity=serial.PARITY_NONE,
                stopbits=serial.STOPBITS_ONE,
                timeout=self.timeout,
            )

    def close(self) -> None:
        with self._lock:
            if self._serial is not None:
                try:
                    self._serial.close()
                except Exception:  # noqa: BLE001
                    pass
            self._serial = None

    def _transact(self, request: bytes, function: int, ok_len: int) -> bytes:
        """Send a request and return the full validated response frame.

        ok_len: total response length for a normal answer, or -1 when the third
        byte is a byte count (read responses).
        """
        if not self.is_open:
            raise ModbusError("port not open")
        ser = self._serial
        assert ser is not None
        ser.reset_input_buffer()
        ser.write(request)
        head = ser.read(3)
        if len(head) < 3:
            raise ModbusError("no answer")
        if head[0] != self.slave:
            raise ModbusError(f"answer from wrong slave {head[0]}")
        if head[1] == (function | 0x80):
            rest = ser.read(2)
            raise ModbusError(f"exception code {head[2]}" if len(rest) == 2 else "short exception frame")
        if head[1] != function:
            raise ModbusError(f"unexpected function 0x{head[1]:02X}")
        total = head[2] + 5 if ok_len < 0 else ok_len
        rest = ser.read(total - 3)
        frame = head + rest
        if len(frame) != total:
            raise ModbusError("short frame")
        if crc16(frame[:-2]) != struct.unpack("<H", frame[-2:])[0]:
            raise ModbusError("CRC mismatch")
        return frame

    def read_holding(self, addr: int, count: int) -> list[int] | None:
        with self._lock:
            try:
                frame = self._transact(build_read_frame(self.slave, addr, count), 0x03, -1)
            except (ModbusError, serial.SerialException, OSError) as exc:
                logger.debug("APU read %d x%d failed: %s", addr, count, exc)
                return None
        data = frame[3:-2]
        if len(data) != count * 2:
            return None
        return list(struct.unpack(f">{count}H", data))

    def write_multiple(self, addr: int, values: list[int]) -> bool:
        with self._lock:
            try:
                self._transact(build_write_frame(self.slave, addr, values), 0x10, 8)
                return True
            except (ModbusError, serial.SerialException, OSError) as exc:
                logger.warning("APU write %d %s refused: %s", addr, values, exc)
                return False
