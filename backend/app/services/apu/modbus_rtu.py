"""Minimal Modbus RTU master for the Moons' M54S drive.

Only the two function codes the APU needs are implemented:
0x03 (Read Holding Registers) and 0x10 (Write Multiple Registers).
Implemented directly on pyserial so the behaviour does not depend on the
pymodbus version installed.
"""

from __future__ import annotations

import logging
import re
import socket
import struct
import threading
from typing import Any

import serial

logger = logging.getLogger(__name__)

_NETWORK_PORT_RE = re.compile(r"^(?:tcp://)?([A-Za-z0-9.\-]+):(\d{1,5})$")


def parse_network_port(port: str | None) -> tuple[str, int] | None:
    """Parse '192.168.1.254:4001' or 'tcp://...' -> ('192.168.1.254', 4001).
    Returns None for standard COM ports (e.g. 'COM3').
    """
    if not port:
        return None
    m = _NETWORK_PORT_RE.match(str(port).strip())
    if not m or not (0 < int(m.group(2)) < 65536):
        return None
    return m.group(1), int(m.group(2))


class _SocketStream:
    """Stream wrapper around a TCP socket exposing the same API as pyserial Serial."""

    def __init__(self, host: str, port: int, timeout: float = 0.6):
        self.host = host
        self.port = port
        self.timeout = timeout
        self._sock: socket.socket | None = None

    @property
    def is_open(self) -> bool:
        return self._sock is not None

    def open(self) -> None:
        self.close()
        s = socket.create_connection((self.host, self.port), timeout=self.timeout)
        s.settimeout(self.timeout)
        self._sock = s

    def close(self) -> None:
        if self._sock is not None:
            try:
                self._sock.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
            try:
                self._sock.close()
            except Exception:
                pass
            self._sock = None

    def reset_input_buffer(self) -> None:
        if self._sock is None:
            return
        self._sock.setblocking(False)
        try:
            while True:
                data = self._sock.recv(4096)
                if not data:
                    break
        except (BlockingIOError, socket.error):
            pass
        finally:
            if self._sock is not None:
                self._sock.setblocking(True)
                self._sock.settimeout(self.timeout)

    def write(self, data: bytes) -> int:
        if self._sock is None:
            raise ModbusError("socket not open")
        self._sock.sendall(data)
        return len(data)

    def read(self, size: int) -> bytes:
        if self._sock is None:
            raise ModbusError("socket not open")
        buf = bytearray()
        while len(buf) < size:
            try:
                chunk = self._sock.recv(size - len(buf))
                if not chunk:
                    break
                buf.extend(chunk)
            except socket.timeout:
                break
        return bytes(buf)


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
    """Thread-safe: every transaction runs under one lock (one master on the bus).
    Supports serial COM ports and TCP/IP sockets (e.g. Moxa/USR-TCP232 converters).
    """

    def __init__(self, port: str, baudrate: int, slave: int, timeout: float = 0.6):
        self.port = str(port).strip()
        self.baudrate = baudrate
        self.slave = slave
        self.timeout = timeout
        self._lock = threading.RLock()
        self._stream: Any = None

    @property
    def is_open(self) -> bool:
        return self._stream is not None and getattr(self._stream, "is_open", False)

    def open(self) -> None:
        with self._lock:
            self.close()
            net = parse_network_port(self.port)
            if net:
                stream = _SocketStream(net[0], net[1], timeout=self.timeout)
                stream.open()
                self._stream = stream
            else:
                self._stream = serial.Serial(
                    port=self.port,
                    baudrate=self.baudrate,
                    bytesize=serial.EIGHTBITS,
                    parity=serial.PARITY_NONE,
                    stopbits=serial.STOPBITS_ONE,
                    timeout=self.timeout,
                )

    def close(self) -> None:
        with self._lock:
            if self._stream is not None:
                try:
                    self._stream.close()
                except Exception:  # noqa: BLE001
                    pass
            self._stream = None

    def _transact(self, request: bytes, function: int, ok_len: int) -> bytes:
        """Send a request and return the full validated response frame.

        ok_len: total response length for a normal answer, or -1 when the third
        byte is a byte count (read responses).
        """
        if not self.is_open:
            raise ModbusError("port not open")
        ser = self._stream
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
