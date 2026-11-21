"""Modbus/TCP client for an SM1690 HPM power supply (Alter AN15200 r1).

Register map (wire addresses are 0-based; the note numbers them from 1):

  Holding  (write)  0     high byte DIGO: bit0 Enable, bit1 Hibernate, bit2 Head Enable
                          low byte  Data Monitor Type: 0 = Va/Ia, 1 = Pforw/Prev, 2 = none
                    1     Reference 0..10000 mV (10000 = 100 %)
                    515   Process Active Timeout, ms (0 = disabled)
  Input    (read)   0     high byte DIGI: bit0 GEN_ALARM, bits1-5 alarm code, bit6 MW READY
                          low byte  STATUS: 1 STANDBY, 2 PREHEATING, 4 READY, 8 RUN
                    3,4   Monitor1, Monitor2
                    5,6   filament hours, power-on hours
                    7,8   SW release (346 = 3.46), machine type (169 = SM1690)

Some register positions (30006-30009) are inferred from the order the note lists them;
verify against real hardware before relying on them. The sim in Documents\\HPM uses the
same map, so C2 and the simulator agree.

This module only talks to the device. Safety decisions (interlock, burst cap, stop on
fault) live in manager.HPMService.
"""

from __future__ import annotations

import logging
import threading
from typing import Any

from pymodbus.client import ModbusTcpClient

from app.services.apu.dual_axis_controller import MODBUS_ID_KWARG

logger = logging.getLogger(__name__)

REG_CONTROL = 0
REG_REFERENCE = 1
REG_PROCESS_TIMEOUT = 515

EXC_TARGET_FAILED = 0x0B  # Modbus "gateway target device failed to respond"

STATUS_NAMES = {1: "STANDBY", 2: "PREHEATING", 4: "READY", 8: "RUN"}
INPUT_REGS = 9


class HPMError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class HPMController:
    def __init__(self, host: str, port: int = 502, unit_id: int = 1, timeout: float = 1.0):
        self.host = host
        self.port = int(port)
        self.unit_id = int(unit_id)
        self.timeout = timeout
        self._client: Any = None
        self._lock = threading.Lock()
        self.connected = False
        self.last_error: str | None = None

    # ---- connection --------------------------------------------------------
    def connect(self) -> bool:
        with self._lock:
            self._close_locked()
            client = ModbusTcpClient(self.host, port=self.port, timeout=self.timeout)
            try:
                ok = bool(client.connect())
            except Exception as exc:  # pragma: no cover - network dependent
                ok, self.last_error = False, str(exc)
            if ok:
                self._client, self.connected, self.last_error = client, True, None
            else:
                self.last_error = self.last_error or f"No answer from {self.host}:{self.port}"
                client.close()
            return self.connected

    def disconnect(self) -> None:
        with self._lock:
            self._close_locked()

    def _close_locked(self) -> None:
        if self._client is not None:
            try:
                self._client.close()
            except Exception:
                pass
        self._client, self.connected = None, False

    # ---- low level ---------------------------------------------------------
    def _call(self, fn_name: str, *args: Any, **kwargs: Any) -> Any:
        with self._lock:
            if not self.connected or self._client is None:
                raise HPMError("not_connected", "HPM is not connected")
            try:
                rr = getattr(self._client, fn_name)(*args, **kwargs, **{MODBUS_ID_KWARG: self.unit_id})
            except Exception as exc:
                self._close_locked()
                self.last_error = str(exc)
                raise HPMError("comm_error", f"HPM communication failed: {exc}") from exc
            if rr is None or rr.isError():
                # An exception response keeps the link open but is still an error.
                code = getattr(rr, "exception_code", None)
                if code == EXC_TARGET_FAILED:
                    self.last_error = "HPM is not responding (powered off or still starting up)"
                else:
                    self.last_error = f"HPM returned an error response (Modbus exception {code})"
                raise HPMError("device_error", self.last_error)
            self.last_error = None
            return rr

    def _read_input(self, count: int = INPUT_REGS) -> list[int]:
        return list(self._call("read_input_registers", 0, count=count).registers)

    def _read_holding(self, address: int, count: int) -> list[int]:
        return list(self._call("read_holding_registers", address, count=count).registers)

    def _write(self, address: int, value: int) -> None:
        self._call("write_register", address, int(value) & 0xFFFF)

    # ---- high level --------------------------------------------------------
    def read_status(self) -> dict[str, Any]:
        """One poll: device state, alarm, monitors and the control image. Doubles as keep-alive."""
        regs = self._read_input()
        control, reference = self._read_holding(REG_CONTROL, 2)
        digi, status = regs[0] >> 8, regs[0] & 0xFF
        monitor_type = control & 0xFF
        if monitor_type == 0:
            monitors = {"anode_voltage_v": regs[3], "anode_current_ma": round(regs[4] / 5.0, 1)}
        elif monitor_type == 1:
            monitors = {"forward_power_w": regs[3], "reflected_power_w": round(regs[4] / 2.0, 1)}
        else:
            monitors = {}
        return {
            "state": STATUS_NAMES.get(status, f"UNKNOWN({status})"),
            "alarm": bool(digi & 0x01),
            "alarm_code": (digi >> 1) & 0x1F,
            "mw_ready": bool(digi & 0x40),
            "enable": bool((control >> 8) & 0x01),
            "hibernate": bool((control >> 8) & 0x02),
            "reference_pct": round(reference / 100.0, 1),
            "monitor_type": monitor_type,
            "monitors": monitors,
            "filament_hours": regs[5],
            "power_on_hours": regs[6],
            "sw_release": regs[7] / 100.0,
            "machine_type": regs[8],
        }

    def set_process_timeout(self, ms: int) -> None:
        self._write(REG_PROCESS_TIMEOUT, ms)

    def set_monitor_type(self, monitor_type: int, enable: bool, hibernate: bool) -> None:
        self.write_control(enable, hibernate, monitor_type)

    def write_control(self, enable: bool, hibernate: bool, monitor_type: int = 1) -> None:
        digo = (1 if enable else 0) | (2 if hibernate else 0)
        self._write(REG_CONTROL, (digo << 8) | (monitor_type & 0xFF))

    def write_reference_pct(self, pct: float) -> None:
        self._write(REG_REFERENCE, int(round(max(0.0, min(100.0, pct)) * 100)))
