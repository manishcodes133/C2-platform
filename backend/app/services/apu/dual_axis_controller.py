"""Dual-Axis APU Positioner Controller.

Controls both Azimuth and Elevation drives over Modbus RTU (serial) or Modbus TCP (network simulator).

Coordinate System:
- ELEVATION:
    * 0 deg is the CENTRE and home position (no homing routine needed).
    * Range: -90 (reverse) ... +90 (forward).
    * Zero position can be calibrated by user ("zero_elevation").
- AZIMUTH:
    * X2 limit switch is the forward end-stop and home position = +170 deg.
    * X1 limit switch is the reverse end-stop = -170 deg.
    * Homing: seeks forward until X2 is reached, then snaps position to +170 deg.
    * At X2 (+170), only reverse moves are allowed.
    * At X1 (-170), only forward moves are allowed.
    * Whenever X1 or X2 is hit, position is re-synchronised.

Position Tracking:
- Open-loop dead-reckoning with rate (deg/s) integration and snap-to-target upon
  normal completion of timed moves.
"""

from __future__ import annotations

import inspect
import json
import logging
import os
import re
import struct
import threading
import time
from typing import Any, Callable

from pymodbus.client import ModbusSerialClient, ModbusTcpClient
import serial.tools.list_ports as _list_ports

from .dual_axis_config import DualAxisAPUConfig

logger = logging.getLogger(__name__)


def _detect_id_kwarg() -> str:
    """pymodbus renamed the drive-address keyword across versions
    (unit= / slave= / device_id=). Detect it from the installed version."""
    try:
        sig = inspect.signature(ModbusSerialClient.read_holding_registers)
        for name in ("device_id", "slave", "unit"):
            if name in sig.parameters:
                return name
    except Exception:
        pass
    return "slave"


MODBUS_ID_KWARG = _detect_id_kwarg()

COMMAND_REGISTER = 40125
JOG_VELOCITY_REGISTER = 40343
DIGITAL_INPUT_STATUS_REGISTER = 40006

CMD_START = 150
CMD_STOP = 216
CMD_MOTOR_ENABLE = 159   # 0x9F "ME"
CMD_MOTOR_DISABLE = 158  # 0x9E "MD"

X1_BIT = 0
X2_BIT = 1
X3_BIT = 2
X4_BIT = 3
LIMIT_SWITCH_MASK = (1 << X1_BIT) | (1 << X2_BIT) | (1 << X3_BIT) | (1 << X4_BIT)

_NETWORK_PORT_RE = re.compile(r"^(?:tcp://)?([A-Za-z0-9.\-]+):(\d{1,5})$")


def parse_network_port(port: str | None) -> tuple[str, int] | None:
    """Parse '192.168.0.105:5020' or 'tcp://...' -> ('192.168.0.105', 5020).
    Returns None for a COM port."""
    if not port:
        return None
    m = _NETWORK_PORT_RE.match(port.strip())
    if not m or not (0 < int(m.group(2)) < 65536):
        return None
    return m.group(1), int(m.group(2))


def make_modbus_client(port: str, baudrate: int, timeout: float, retries: int | None = None):
    """Build Modbus TCP client for 'IP:port', or Modbus RTU serial client otherwise."""
    network = parse_network_port(port)
    kwargs: dict[str, Any] = {"timeout": timeout}
    if retries is not None:
        kwargs["retries"] = retries

    def _build(**kw):
        if network:
            return ModbusTcpClient(network[0], port=network[1], **kw)
        return ModbusSerialClient(port=port, baudrate=baudrate, **kw)

    try:
        return _build(**kwargs)
    except TypeError:
        kwargs.pop("retries", None)
        return _build(**kwargs)


def list_serial_ports() -> list[dict[str, str]]:
    """Return visible COM ports as [{'device': 'COM4', 'label': 'COM4 (USB-SERIAL CH340)'}]."""
    ports = []
    try:
        for p in _list_ports.comports():
            device = p.device
            desc = (p.description or "").strip()
            label = f"{device} ({desc})" if desc and desc.lower() != "n/a" else device
            ports.append({"device": device, "label": label})
    except Exception:
        pass

    def _sort_key(entry):
        digits = "".join(ch for ch in entry["device"] if ch.isdigit())
        return int(digits) if digits.isdigit() else 0

    ports.sort(key=_sort_key)
    return ports


def list_serial_ports_detailed() -> list[dict[str, str]]:
    """Return COM ports with hardware ID and USB serial number."""
    ports = []
    try:
        for p in _list_ports.comports():
            device = p.device
            desc = (p.description or "").strip()
            label = f"{device} ({desc})" if desc and desc.lower() != "n/a" else device
            ports.append({
                "device": device,
                "label": label,
                "serial": (getattr(p, "serial_number", None) or "").strip(),
                "hwid": (getattr(p, "hwid", None) or "").strip(),
            })
    except Exception:
        pass

    def _sort_key(entry):
        digits = "".join(ch for ch in entry["device"] if ch.isdigit())
        return int(digits) if digits.isdigit() else 0

    ports.sort(key=_sort_key)
    return ports


def _port_key(info: dict[str, Any]) -> str:
    """Stable identifier for a USB-serial adapter."""
    return info.get("serial") or info.get("hwid") or ""


class DualAxisAPURefusal(Exception):
    """Raised when a command is rejected before execution (e.g., out of range, limit hit, not homed)."""

    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


class DualAxisAPUController:
    """Plain-Python dual-axis APU controller for Azimuth and Elevation drives."""

    def __init__(
        self,
        cfg: DualAxisAPUConfig | None = None,
        az_port: str | None = None,
        el_port: str | None = None,
        baudrate: int | None = None,
        log_callback: Callable[[str], None] | None = None,
    ):
        self.cfg = cfg or DualAxisAPUConfig.from_env()
        self.baudrate = baudrate or self.cfg.DEFAULT_BAUDRATE
        self._log_callback = log_callback

        self.az_port: str | None = None
        self.el_port: str | None = None
        self.az_client: Any = None
        self.el_client: Any = None
        self.az_available: bool = False
        self.el_available: bool = False

        self._locks: dict[int, threading.Lock] = {}
        self._is_running = True

        # Speeds
        self.az_speed = min(self.cfg.DEFAULT_AZ_SPEED, self.cfg.AZ_MAX_RPM)
        self.el_speed = min(self.cfg.DEFAULT_EL_SPEED, self.cfg.EL_MAX_RPM)
        self.az_dir = "forward"
        self.el_dir = "forward"

        # Table mode speeds
        self.table_az_speed = min(self.cfg.TABLE_AZ_RPM, self.cfg.TABLE_AZ_MAX_RPM)
        self.table_el_speed = min(self.cfg.TABLE_EL_RPM, self.cfg.TABLE_EL_MAX_RPM)

        # Sequences
        self.stop_sequence = False
        self.sequence_steps: list[dict[str, Any]] = []

        # Position tracking
        self.az_position = self.cfg.AZ_HOME_ANGLE
        self.el_position = 0.0
        self._az_motion: dict[str, Any] | None = None
        self._el_motion: dict[str, Any] | None = None
        self._motion_lock = threading.Lock()

        self.latest_notification: str | None = None

        # Limit switches
        self.az_x1_active = False
        self.az_x2_active = False
        self.az_x3_active = False
        self.az_x4_active = False
        self.az_limit_active = False

        self.el_x1_active = False
        self.el_x2_active = False
        self.el_x3_active = False
        self.el_x4_active = False
        self.el_limit_active = False

        # Homing & brake state
        self.az_homed = False
        self._az_homing = False
        self._az_brake_engaged = True
        self._el_brake_engaged = True

        # Polarity mapping
        self._active_low = {
            "az": (
                self.cfg.AZ_X1_ACTIVE_LOW,
                self.cfg.AZ_X2_ACTIVE_LOW,
                self.cfg.AZ_X3_ACTIVE_LOW,
                self.cfg.AZ_X4_ACTIVE_LOW,
            ),
            "el": (
                self.cfg.EL_X1_ACTIVE_LOW,
                self.cfg.EL_X2_ACTIVE_LOW,
                self.cfg.EL_X3_ACTIVE_LOW,
                self.cfg.EL_X4_ACTIVE_LOW,
            ),
        }

        # Background thread for polling limits
        self._limit_thread = threading.Thread(target=self._limit_switch_loop, daemon=True)
        self._limit_thread.start()

        if az_port:
            self.set_port("az", az_port)
        if el_port:
            self.set_port("el", el_port)

    def log(self, message: str) -> None:
        logger.info(message)
        if self._log_callback:
            try:
                self._log_callback(message)
            except Exception:
                pass

    # ── Speed Calculations ───────────────────────────────────────────────────

    def az_deg_per_sec(self, rpm: float) -> float:
        """Standard azimuth travel speed in deg/s at given RPM."""
        if self.cfg.AZ_REF_SECONDS <= 0 or self.cfg.AZ_REF_RPM <= 0:
            return 0.0
        return abs(float(rpm)) * self.cfg.AZ_REF_DEG / (self.cfg.AZ_REF_SECONDS * self.cfg.AZ_REF_RPM)

    def el_deg_per_sec(self, rpm: float) -> float:
        """Standard elevation travel speed in deg/s at given RPM."""
        if self.cfg.EL_REF_SECONDS <= 0 or self.cfg.EL_REF_RPM <= 0:
            return 0.0
        return abs(float(rpm)) * self.cfg.EL_REF_DEG / (self.cfg.EL_REF_SECONDS * self.cfg.EL_REF_RPM)

    def table_az_deg_per_sec(self, rpm: float) -> float:
        """Table-mode azimuth travel speed in deg/s at given RPM."""
        if self.cfg.TABLE_AZ_CAL_SECONDS <= 0 or self.cfg.TABLE_AZ_CAL_RPM <= 0:
            return 0.0
        return abs(float(rpm)) * self.cfg.TABLE_AZ_CAL_DEG / (self.cfg.TABLE_AZ_CAL_SECONDS * self.cfg.TABLE_AZ_CAL_RPM)

    def table_el_deg_per_sec(self, rpm: float) -> float:
        """Table-mode elevation travel speed in deg/s at given RPM."""
        if self.cfg.TABLE_EL_CAL_SECONDS <= 0 or self.cfg.TABLE_EL_CAL_RPM <= 0:
            return 0.0
        return abs(float(rpm)) * self.cfg.TABLE_EL_CAL_DEG / (self.cfg.TABLE_EL_CAL_SECONDS * self.cfg.TABLE_EL_CAL_RPM)

    def max_rpm(self, axis: str) -> int:
        return self.cfg.AZ_MAX_RPM if axis == "az" else self.cfg.EL_MAX_RPM

    def table_max_rpm(self, axis: str) -> int:
        return self.cfg.TABLE_AZ_MAX_RPM if axis == "az" else self.cfg.TABLE_EL_MAX_RPM

    @staticmethod
    def _parse_rpm(value: Any) -> int | None:
        try:
            return abs(int(float(value)))
        except (TypeError, ValueError):
            return None

    def check_speeds(self, az: Any = None, el: Any = None) -> str | None:
        """Validate standard speeds. Returns error message or None."""
        for axis, name, val in (("az", "Azimuth", az), ("el", "Elevation", el)):
            if val is None or (isinstance(val, str) and val.strip() == ""):
                continue
            rpm = self._parse_rpm(val)
            if rpm is None:
                return f"{name} speed must be a number."
            if rpm > self.max_rpm(axis):
                return f"{name} speed can't be more than {self.max_rpm(axis)} RPM."
        return None

    def set_speeds(self, az: Any = None, el: Any = None) -> dict[str, int]:
        """Apply speeds typed in the frontend. Values above axis max are rejected."""
        if az is not None:
            rpm = self._parse_rpm(az)
            if rpm is not None and rpm <= self.cfg.AZ_MAX_RPM:
                self.az_speed = rpm
        if el is not None:
            rpm = self._parse_rpm(el)
            if rpm is not None and rpm <= self.cfg.EL_MAX_RPM:
                self.el_speed = rpm
        return {"az_speed": self.az_speed, "el_speed": self.el_speed}

    def check_table_speeds(self, az: Any = None, el: Any = None) -> str | None:
        """Validate table-mode speeds."""
        for axis, name, val in (("az", "Azimuth", az), ("el", "Elevation", el)):
            if val is None or (isinstance(val, str) and val.strip() == ""):
                continue
            rpm = self._parse_rpm(val)
            if rpm is None:
                return f"{name} speed must be a number."
            if rpm > self.table_max_rpm(axis):
                return f"{name} speed can't be more than {self.table_max_rpm(axis)} RPM in table mode."
        return None

    def set_table_speeds(self, az: Any = None, el: Any = None) -> dict[str, int]:
        """Apply table-mode speeds."""
        if az is not None:
            rpm = self._parse_rpm(az)
            if rpm is not None and rpm <= self.cfg.TABLE_AZ_MAX_RPM:
                self.table_az_speed = rpm
        if el is not None:
            rpm = self._parse_rpm(el)
            if rpm is not None and rpm <= self.cfg.TABLE_EL_MAX_RPM:
                self.table_el_speed = rpm
        return {"table_az_speed": self.table_az_speed, "table_el_speed": self.table_el_speed}

    def _az_manual_speed(self) -> int:
        if self.az_homed or not self.cfg.PRE_HOME_MANUAL_RPM:
            return min(self.az_speed, self.cfg.AZ_MAX_RPM)
        return min(self.az_speed, self.cfg.PRE_HOME_MANUAL_RPM, self.cfg.AZ_MAX_RPM)

    def _el_manual_speed(self) -> int:
        return min(self.el_speed, self.cfg.EL_MAX_RPM)

    # ── COM / Network Port Connection ────────────────────────────────────────

    def set_port(self, axis: str, port: str) -> bool:
        """Connect axis ('az' or 'el') to port (COM port or 'IP:port')."""
        if axis not in ("az", "el"):
            raise ValueError("axis must be 'az' or 'el'")

        axis_name = "Azimuth" if axis == "az" else "Elevation"
        old_client = self.az_client if axis == "az" else self.el_client

        if old_client is not None:
            try:
                offset = COMMAND_REGISTER - 40001
                old_client.write_register(offset, CMD_STOP, **{MODBUS_ID_KWARG: 1})
                if self.cfg.SERVO_BRAKE_CONTROL_ENABLED:
                    old_client.write_register(offset, CMD_MOTOR_DISABLE, **{MODBUS_ID_KWARG: 1})
            except Exception:
                pass
            if axis == "az":
                self._stop_az_tracking()
            else:
                self._stop_el_tracking()
            try:
                old_client.close()
            except Exception:
                pass
            self._locks.pop(id(old_client), None)

        client = make_modbus_client(port, self.baudrate, timeout=1.0)
        connected = False
        try:
            connected = client.connect()
        except Exception as e:
            self.log(f"[WARN] {axis_name} connect error on {port}: {e}")

        self._locks[id(client)] = threading.Lock()

        if axis == "az":
            self.az_client = client
            self.az_port = port
            self.az_available = connected
            self.az_homed = False
            self.az_x1_active = self.az_x2_active = False
            self.az_x3_active = self.az_x4_active = False
            self.az_limit_active = False
            self._az_brake_engaged = True
        else:
            self.el_client = client
            self.el_port = port
            self.el_available = connected
            self.el_x1_active = self.el_x2_active = False
            self.el_x3_active = self.el_x4_active = False
            self.el_limit_active = False
            self._el_brake_engaged = True

        if connected:
            self.log(f"[OK] {axis_name} connected on {port}")
            if self.cfg.SERVO_BRAKE_CONTROL_ENABLED:
                try:
                    offset = COMMAND_REGISTER - 40001
                    client.write_register(offset, CMD_MOTOR_DISABLE, **{MODBUS_ID_KWARG: 1})
                    time.sleep(self.cfg.BRAKE_ENGAGE_WAIT)
                except Exception as e:
                    self.log(f"[WARN] {axis_name} initial Motor Disable failed: {e}")
        else:
            self.log(f"[WARN] {axis_name} NOT connected ({port})")

        return connected

    def get_port_status(self) -> dict[str, Any]:
        return {
            "az_port": self.az_port,
            "el_port": self.el_port,
            "az_available": self.az_available,
            "el_available": self.el_available,
        }

    # ── Port Auto-Detect & Memory ────────────────────────────────────────────

    def _load_port_memory(self) -> dict[str, Any]:
        try:
            if os.path.exists(self.cfg.PORT_MEMORY_FILE):
                with open(self.cfg.PORT_MEMORY_FILE, "r") as f:
                    data = json.load(f)
                if isinstance(data, dict):
                    return data
        except Exception as e:
            self.log(f"[WARN] Could not read {self.cfg.PORT_MEMORY_FILE}: {e}")
        return {}

    def remember_ports(self, az_port: str, el_port: str) -> None:
        try:
            memory = self._load_port_memory()
            if parse_network_port(az_port) and parse_network_port(el_port):
                memory["network"] = {"az": az_port, "el": el_port}
            else:
                info = {p["device"]: p for p in list_serial_ports_detailed()}
                az_key = _port_key(info.get(az_port, {}))
                el_key = _port_key(info.get(el_port, {}))
                if not (az_key and el_key and az_key != el_key):
                    return
                memory["az"], memory["el"] = az_key, el_key
            with open(self.cfg.PORT_MEMORY_FILE, "w") as f:
                json.dump(memory, f)
            self.log(f"[PORTS] Remembered azimuth={az_port}, elevation={el_port}")
        except Exception as e:
            self.log(f"[WARN] Could not save {self.cfg.PORT_MEMORY_FILE}: {e}")

    def remembered_network(self) -> dict[str, str]:
        net = self._load_port_memory().get("network")
        return net if isinstance(net, dict) else {}

    def test_network(self, az_port: str, el_port: str) -> dict[str, Any]:
        result = {}
        for axis, port in (("az", az_port), ("el", el_port)):
            in_use = self.az_available if axis == "az" else self.el_available
            current = self.az_port if axis == "az" else self.el_port
            result[axis] = (in_use and port == current) or self._probe_port(port)
        result["ok"] = bool(result.get("az") and result.get("el"))
        if result["ok"]:
            result["message"] = "Both drives answer. Press Connect."
        else:
            missing = [
                f"{name} ({port})"
                for name, axis, port in (("azimuth", "az", az_port), ("elevation", "el", el_port))
                if not result.get(axis)
            ]
            result["message"] = (
                "No answer from "
                + " and ".join(missing)
                + ". Check that the simulator is running, the IP address, and firewall."
            )
        self.log(f"[PORTS] Network test az={az_port}:{result.get('az')} el={el_port}:{result.get('el')}")
        return result

    def _probe_port(self, port: str) -> bool:
        client = None
        try:
            client = make_modbus_client(port, self.baudrate, timeout=self.cfg.AUTO_DETECT_TIMEOUT, retries=0)
            if not client.connect():
                return False
            offset = DIGITAL_INPUT_STATUS_REGISTER - 40001
            rr = client.read_holding_registers(offset, count=1, **{MODBUS_ID_KWARG: 1})
            return rr is not None and not rr.isError()
        except Exception:
            return False
        finally:
            try:
                if client is not None:
                    client.close()
            except Exception:
                pass

    def scan_ports(self) -> dict[str, Any]:
        memory = self._load_port_memory()
        ports = list_serial_ports_detailed()

        keys = [_port_key(p) for p in ports if _port_key(p)]
        ambiguous = len(set(keys)) != len(keys)

        results = []
        for p in ports:
            entry = {
                "device": p["device"],
                "label": p["label"],
                "responds": False,
                "in_use": None,
                "remembered": None,
            }
            if self.az_available and p["device"] == self.az_port:
                entry["responds"] = True
                entry["in_use"] = "az"
            elif self.el_available and p["device"] == self.el_port:
                entry["responds"] = True
                entry["in_use"] = "el"
            else:
                entry["responds"] = self._probe_port(p["device"])
            key = _port_key(p)
            if key and not ambiguous:
                if key == memory.get("az"):
                    entry["remembered"] = "az"
                elif key == memory.get("el"):
                    entry["remembered"] = "el"
            results.append(entry)

        drives = [e for e in results if e["responds"]]
        suggest: dict[str, str | None] = {"az": None, "el": None}
        for e in drives:
            axis = e["in_use"] or e["remembered"]
            if axis and suggest.get(axis) is None:
                suggest[axis] = e["device"]

        if len(drives) == 2:
            others = [e["device"] for e in drives if e["device"] not in suggest.values()]
            if len(others) == 1:
                if suggest["az"] and not suggest["el"]:
                    suggest["el"] = others[0]
                elif suggest["el"] and not suggest["az"]:
                    suggest["az"] = others[0]

        complete = bool(suggest["az"] and suggest["el"])
        if complete:
            message = (
                f"Both drives found. Azimuth: {suggest['az']}, Elevation: {suggest['el']}. "
                "Press Connect to use them."
            )
        elif not drives:
            message = "No drive answered on any COM port. Check power, cables and baud rate, then scan again."
        elif len(drives) == 1:
            message = "Only one drive answered. Check the other drive's power and cable, then scan again."
        else:
            message = (
                f"{len(drives)} drives answered. Use Identify (brake click, no motion) to see which is which."
            )

        self.log(f"[PORTS] Scan: {len(drives)} drive(s) found, suggest={suggest}")
        return {"ports": results, "suggest": suggest, "complete": complete, "message": message}

    def identify_port(self, port: str) -> tuple[bool, str]:
        """Pulse servo enable and disable (brake click, NO motion) to identify an axis."""
        if (self.az_available and port == self.az_port) or (self.el_available and port == self.el_port):
            return False, f"{port} is already connected - cannot identify while in use."
        client = None
        try:
            client = make_modbus_client(port, self.baudrate, timeout=1.0)
            if not client.connect():
                return False, f"Could not open {port}."
            offset = COMMAND_REGISTER - 40001
            client.write_register(offset, CMD_MOTOR_ENABLE, **{MODBUS_ID_KWARG: 1})
            time.sleep(self.cfg.BRAKE_RELEASE_WAIT + 1.0)
            client.write_register(offset, CMD_MOTOR_DISABLE, **{MODBUS_ID_KWARG: 1})
            time.sleep(self.cfg.BRAKE_ENGAGE_WAIT)
            return True, f"Identify pulse sent on {port} - listen for brake click."
        except Exception as e:
            return False, f"Identify failed on {port}: {e}"
        finally:
            try:
                if client is not None:
                    client.close()
            except Exception:
                pass

    # ── Brake Control ────────────────────────────────────────────────────────

    def _ensure_brake_released(self, axis: str) -> None:
        if not self.cfg.SERVO_BRAKE_CONTROL_ENABLED:
            return
        client = self.az_client if axis == "az" else self.el_client
        engaged = self._az_brake_engaged if axis == "az" else self._el_brake_engaged
        if not engaged or client is None:
            return
        self.send_cmd(client, CMD_MOTOR_ENABLE)
        if axis == "az":
            self._az_brake_engaged = False
        else:
            self._el_brake_engaged = False
        time.sleep(self.cfg.BRAKE_RELEASE_WAIT)

    def _ensure_brake_engaged(self, axis: str) -> None:
        if not self.cfg.SERVO_BRAKE_CONTROL_ENABLED:
            return
        client = self.az_client if axis == "az" else self.el_client
        engaged = self._az_brake_engaged if axis == "az" else self._el_brake_engaged
        if engaged or client is None:
            return
        self.send_cmd(client, CMD_MOTOR_DISABLE)
        time.sleep(self.cfg.BRAKE_ENGAGE_WAIT)
        if axis == "az":
            self._az_brake_engaged = True
        else:
            self._el_brake_engaged = True

    # ── Limit Switches & Input Reading ───────────────────────────────────────

    def _read_digital_inputs(self, client: Any) -> int | None:
        lock = self._locks.get(id(client))
        offset = DIGITAL_INPUT_STATUS_REGISTER - 40001
        try:
            if lock:
                with lock:
                    rr = client.read_holding_registers(offset, count=1, **{MODBUS_ID_KWARG: 1})
            else:
                rr = client.read_holding_registers(offset, count=1, **{MODBUS_ID_KWARG: 1})
            if rr is None or rr.isError():
                return None
            return rr.registers[0]
        except Exception as e:
            logger.debug("[WARN] Modbus Read Error (limit switches): %s", e)
            return None

    def _decode_inputs(self, value: int, axis: str) -> tuple[bool, bool, bool, bool]:
        bits = (X1_BIT, X2_BIT, X3_BIT, X4_BIT)
        out = []
        for bit, active_low in zip(bits, self._active_low[axis]):
            raw = bool((value >> bit) & 1)
            out.append((not raw) if active_low else raw)
        return tuple(out)  # type: ignore

    def _read_az_sensor_bits(self) -> tuple[bool, bool, bool, bool]:
        value = self._read_digital_inputs(self.az_client)
        if value is None:
            return (self.az_x1_active, self.az_x2_active, self.az_x3_active, self.az_x4_active)
        return self._decode_inputs(value, "az")

    def _limit_switch_loop(self) -> None:
        while self._is_running:
            try:
                if self.az_available and self.az_client:
                    self._check_limit(self.az_client, axis="az")
                if self.el_available and self.el_client:
                    self._check_limit(self.el_client, axis="el")
            except Exception as e:
                logger.debug("Limit switch poll iteration failed: %s", e)
            time.sleep(self.cfg.LIMIT_POLL_INTERVAL)

    def _check_limit(self, client: Any, axis: str) -> None:
        value = self._read_digital_inputs(client)
        if value is None:
            return

        x1, x2, x3, x4 = self._decode_inputs(value, axis)
        if axis == "az":
            self._check_az_limits(x1, x2, x3, x4, value)
        else:
            self._check_el_limits(x1, x2, x3, x4, value)

    def _check_az_limits(self, x1: bool, x2: bool, x3: bool, x4: bool, raw_value: int) -> None:
        if self.cfg.AZ_IGNORE_AUX_INPUTS:
            x3 = False
            x4 = False

        if x2 and not self.az_x2_active:
            self.az_x2_active = True
            self.stop_azimuth()
            self._set_az_position(self.cfg.AZ_MAX_ANGLE)
            self.latest_notification = (
                f"🛑 AZIMUTH AT FORWARD LIMIT (X2, {self.cfg.AZ_MAX_ANGLE:g}°) - stopped. Move REVERSE to clear."
            )
            self.log("[LIMIT] AZ X2 (forward end, +170) triggered - stopped, position synced")
        elif not x2 and self.az_x2_active:
            self.az_x2_active = False
            self.log("[LIMIT] AZ X2 (forward end) cleared")

        if x1 and not self.az_x1_active:
            self.az_x1_active = True
            self.stop_azimuth()
            self._set_az_position(self.cfg.AZ_MIN_ANGLE)
            self.latest_notification = (
                f"🛑 AZIMUTH AT REVERSE LIMIT (X1, {self.cfg.AZ_MIN_ANGLE:g}°) - stopped. Move FORWARD to clear."
            )
            self.log("[LIMIT] AZ X1 (reverse end, -170) triggered - stopped, position synced")
        elif not x1 and self.az_x1_active:
            self.az_x1_active = False
            self.log("[LIMIT] AZ X1 (reverse end) cleared")

        was_x34 = self.az_x3_active or self.az_x4_active
        self.az_x3_active, self.az_x4_active = x3, x4
        if (x3 or x4) and not was_x34:
            self.stop_azimuth()
            self.latest_notification = "🛑 AZIMUTH STOPPED - auxiliary input (X3/X4) triggered"
            self.log(f"[LIMIT] AZ X3/X4 triggered (IS=0x{raw_value:04X}) - motor stopped")
        elif not (x3 or x4) and was_x34:
            self.log("[LIMIT] AZ X3/X4 cleared")

        self.az_limit_active = x1 or x2 or x3 or x4

    def _check_el_limits(self, x1: bool, x2: bool, x3: bool, x4: bool, raw_value: int) -> None:
        if self.cfg.EL_IGNORE_AUX_INPUTS:
            x3 = False
            x4 = False

        if x1 and not self.el_x1_active:
            self.el_x1_active = True
            self.stop_elevation()
            self.latest_notification = "🛑 ELEVATION AT FORWARD LIMIT (X1) - stopped. Move REVERSE to clear."
            self.log("[LIMIT] EL X1 (forward end) triggered - stopped")
        elif not x1 and self.el_x1_active:
            self.el_x1_active = False
            self.log("[LIMIT] EL X1 (forward end) cleared")

        if x2 and not self.el_x2_active:
            self.el_x2_active = True
            self.stop_elevation()
            self.latest_notification = "🛑 ELEVATION AT REVERSE LIMIT (X2) - stopped. Move FORWARD to clear."
            self.log("[LIMIT] EL X2 (reverse end) triggered - stopped")
        elif not x2 and self.el_x2_active:
            self.el_x2_active = False
            self.log("[LIMIT] EL X2 (reverse end) cleared")

        was_x34 = self.el_x3_active or self.el_x4_active
        self.el_x3_active, self.el_x4_active = x3, x4
        if (x3 or x4) and not was_x34:
            self.stop_elevation()
            self.latest_notification = "🛑 ELEVATION STOPPED - auxiliary input (X3/X4) triggered"
            self.log(f"[LIMIT] EL X3/X4 triggered (IS=0x{raw_value:04X}) - motor stopped")
        elif not (x3 or x4) and was_x34:
            self.log("[LIMIT] EL X3/X4 cleared")

        self.el_limit_active = x1 or x2 or x3 or x4

    def get_limit_status(self) -> dict[str, Any]:
        return {
            "az_limit": self.az_limit_active,
            "el_limit": self.el_limit_active,
            "az_x1": self.az_x1_active,
            "az_x2": self.az_x2_active,
            "el_x1": self.el_x1_active,
            "el_x2": self.el_x2_active,
        }

    def _az_move_blocked(self, forward: bool) -> bool:
        if self.az_x3_active or self.az_x4_active:
            self.log("[LIMIT] AZ move blocked - auxiliary input (X3/X4) active")
            self.latest_notification = "🛑 AZIMUTH move blocked - auxiliary input (X3/X4) active"
            return True
        if forward and self.az_x2_active:
            self.log("[LIMIT] AZ move blocked - already at forward limit (X2)")
            self.latest_notification = "🛑 AZIMUTH already at FORWARD limit (X2) - move REVERSE instead"
            return True
        if (not forward) and self.az_x1_active:
            self.log("[LIMIT] AZ move blocked - already at reverse limit (X1)")
            self.latest_notification = "🛑 AZIMUTH already at REVERSE limit (X1) - move FORWARD instead"
            return True
        return False

    def _el_move_blocked(self, forward: bool) -> bool:
        if self.el_x3_active or self.el_x4_active:
            self.log("[LIMIT] EL move blocked - auxiliary input (X3/X4) active")
            self.latest_notification = "🛑 ELEVATION move blocked - auxiliary input (X3/X4) active"
            return True
        if forward and self.el_x1_active:
            self.log("[LIMIT] EL move blocked - already at forward limit (X1)")
            self.latest_notification = "🛑 ELEVATION already at FORWARD limit (X1) - move REVERSE instead"
            return True
        if (not forward) and self.el_x2_active:
            self.log("[LIMIT] EL move blocked - already at reverse limit (X2)")
            self.latest_notification = "🛑 ELEVATION already at REVERSE limit (X2) - move FORWARD instead"
            return True
        return False

    # ── Dead-Reckoning Position Tracking ─────────────────────────────────────

    @staticmethod
    def _clamp(value: float, lo: float, hi: float) -> float:
        return max(lo, min(hi, value))

    def _set_az_position(self, value: float) -> None:
        with self._motion_lock:
            self._az_motion = None
            self.az_position = value

    def _begin_az_tracking(self, forward: bool, rpm: float, force_new: bool = False, dps: float | None = None) -> dict[str, Any]:
        speed = self.az_deg_per_sec(rpm) if dps is None else dps
        rate = speed if forward else -speed
        with self._motion_lock:
            if self._az_motion and self._az_motion["rate"] == rate and not force_new:
                return self._az_motion
            self._commit_az_position_locked()
            self._az_motion = {"start_time": time.time(), "start_pos": self.az_position, "rate": rate}
            return self._az_motion

    def _commit_az_position_locked(self) -> None:
        if self._az_motion:
            elapsed = time.time() - self._az_motion["start_time"]
            pos = self._az_motion["start_pos"] + self._az_motion["rate"] * elapsed
            self.az_position = self._clamp(pos, self.cfg.AZ_MIN_ANGLE, self.cfg.AZ_MAX_ANGLE)
            self._az_motion = None

    def _stop_az_tracking(self, snap_to: float | None = None, token: dict[str, Any] | None = None) -> None:
        with self._motion_lock:
            if snap_to is not None and token is not None and self._az_motion is token:
                self._az_motion = None
                self.az_position = snap_to
            else:
                self._commit_az_position_locked()

    def get_az_position(self) -> float:
        with self._motion_lock:
            if self._az_motion:
                elapsed = time.time() - self._az_motion["start_time"]
                pos = self._az_motion["start_pos"] + self._az_motion["rate"] * elapsed
                return self._clamp(pos, self.cfg.AZ_MIN_ANGLE, self.cfg.AZ_MAX_ANGLE)
            return self.az_position

    def _begin_el_tracking(self, forward: bool, rpm: float, force_new: bool = False, dps: float | None = None) -> dict[str, Any]:
        speed = self.el_deg_per_sec(rpm) if dps is None else dps
        rate = speed if forward else -speed
        with self._motion_lock:
            if self._el_motion and self._el_motion["rate"] == rate and not force_new:
                return self._el_motion
            self._commit_el_position_locked()
            self._el_motion = {"start_time": time.time(), "start_pos": self.el_position, "rate": rate}
            return self._el_motion

    def _commit_el_position_locked(self) -> None:
        if self._el_motion:
            elapsed = time.time() - self._el_motion["start_time"]
            pos = self._el_motion["start_pos"] + self._el_motion["rate"] * elapsed
            self.el_position = self._clamp(pos, self.cfg.EL_MIN_ANGLE, self.cfg.EL_MAX_ANGLE)
            self._el_motion = None

    def _stop_el_tracking(self, snap_to: float | None = None, token: dict[str, Any] | None = None) -> None:
        with self._motion_lock:
            if snap_to is not None and token is not None and self._el_motion is token:
                self._el_motion = None
                self.el_position = snap_to
            else:
                self._commit_el_position_locked()

    def get_el_position(self) -> float:
        with self._motion_lock:
            if self._el_motion:
                elapsed = time.time() - self._el_motion["start_time"]
                pos = self._el_motion["start_pos"] + self._el_motion["rate"] * elapsed
                return self._clamp(pos, self.cfg.EL_MIN_ANGLE, self.cfg.EL_MAX_ANGLE)
            return self.el_position

    def is_busy(self) -> bool:
        """True while either axis is moving or azimuth is homing."""
        with self._motion_lock:
            moving = self._az_motion is not None or self._el_motion is not None
        return moving or self._az_homing

    def _motion_is_current(self, axis: str, token: dict[str, Any] | None) -> bool:
        with self._motion_lock:
            return (self._az_motion if axis == "az" else self._el_motion) is token

    def zero_elevation(self) -> None:
        """Set current physical position as 0 degrees centre/home."""
        self.stop_elevation()
        with self._motion_lock:
            self._el_motion = None
            self.el_position = 0.0
        self.latest_notification = "✅ Elevation centre (0°) set at current position"
        self.log("[EL] Position zeroed by user.")

    def get_positions(self) -> dict[str, Any]:
        return {
            "az": round(self.get_az_position(), 2),
            "el": round(self.get_el_position(), 2),
            "az_limit": self.az_limit_active,
            "el_limit": self.el_limit_active,
            "az_x1": self.az_x1_active,
            "az_x2": self.az_x2_active,
            "az_homed": self.az_homed,
            "az_homing": self._az_homing,
            "el_x1": self.el_x1_active,
            "el_x2": self.el_x2_active,
            "az_speed": self.az_speed,
            "el_speed": self.el_speed,
        }

    # ── Low Level Modbus ─────────────────────────────────────────────────────

    def safe_write(self, client: Any, func: Callable[[], None]) -> None:
        lock = self._locks.get(id(client))
        try:
            if lock:
                with lock:
                    func()
            else:
                func()
        except Exception as e:
            self.log(f"[WARN] Modbus Error: {e}")

    def set_speed(self, client: Any, rpm: float) -> None:
        packed = struct.pack(">i", int(rpm))
        high, low = struct.unpack(">HH", packed)
        offset = JOG_VELOCITY_REGISTER - 40001
        self.safe_write(client, lambda: client.write_registers(offset, [high, low], **{MODBUS_ID_KWARG: 1}))

    def send_cmd(self, client: Any, value: int) -> None:
        offset = COMMAND_REGISTER - 40001
        self.safe_write(client, lambda: client.write_register(offset, value, **{MODBUS_ID_KWARG: 1}))

    def calculate_duration(self, angle: float, axis_type: str, rpm: float | None = None) -> float:
        angle = abs(float(angle))
        if axis_type == "azimuth":
            rate = self.az_deg_per_sec(self.az_speed if rpm is None else rpm)
        else:
            rate = self.el_deg_per_sec(self.el_speed if rpm is None else rpm)
        if rate <= 0:
            return 0.0
        return angle / rate

    # ── Jog / Single-Axis Manual Motion ──────────────────────────────────────

    def run_azimuth(self, forward: bool = True) -> None:
        if not self.az_available:
            return
        if self._az_move_blocked(forward):
            return
        speed = self._az_manual_speed()
        rpm = speed if forward else -speed
        self._ensure_brake_released("az")
        self.set_speed(self.az_client, rpm)
        time.sleep(0.02)
        self.send_cmd(self.az_client, CMD_START)
        self._begin_az_tracking(forward, rpm)

    def run_elevation(self, forward: bool = True) -> None:
        if not self.el_available:
            return
        if self._el_move_blocked(forward):
            return
        speed = self._el_manual_speed()
        rpm = speed if forward else -speed
        self._ensure_brake_released("el")
        self.set_speed(self.el_client, rpm)
        time.sleep(0.02)
        self.send_cmd(self.el_client, CMD_START)
        self._begin_el_tracking(forward, rpm)

    def stop_azimuth(self) -> None:
        if self.az_available and self.az_client:
            self.send_cmd(self.az_client, CMD_STOP)
            self._ensure_brake_engaged("az")
        self._stop_az_tracking()

    def stop_elevation(self) -> None:
        if self.el_available and self.el_client:
            self.send_cmd(self.el_client, CMD_STOP)
            self._ensure_brake_engaged("el")
        self._stop_el_tracking()

    def stop_all_motion(self) -> None:
        self.stop_sequence = True
        self.stop_azimuth()
        self.stop_elevation()

    def manual_azimuth(self) -> None:
        if not self.az_available:
            return
        forward = (self.az_dir == "forward")
        if self._az_move_blocked(forward):
            return
        speed = self._az_manual_speed()
        if not self.az_homed and self.cfg.PRE_HOME_MANUAL_RPM and self.az_speed > self.cfg.PRE_HOME_MANUAL_RPM:
            self.log(
                f"[SAFETY] Azimuth not homed - speed capped at {self.cfg.PRE_HOME_MANUAL_RPM} RPM (requested {self.az_speed})"
            )
        rpm = speed if forward else -speed
        self._ensure_brake_released("az")
        self.set_speed(self.az_client, rpm)
        time.sleep(0.1)
        self.send_cmd(self.az_client, CMD_START)
        self._begin_az_tracking(forward, rpm)
        self.log(f"[JOG] Azimuth {'forward' if forward else 'reverse'} at {speed} RPM")

    def manual_elevation(self) -> None:
        if not self.el_available:
            return
        forward = (self.el_dir == "forward")
        if self._el_move_blocked(forward):
            return
        speed = self._el_manual_speed()
        rpm = speed if forward else -speed
        self._ensure_brake_released("el")
        self.set_speed(self.el_client, rpm)
        time.sleep(0.1)
        self.send_cmd(self.el_client, CMD_START)
        self._begin_el_tracking(forward, rpm)
        self.log(f"[JOG] Elevation {'forward' if forward else 'reverse'} at {speed} RPM")

    # ── Go-To Absolute Target Motion ─────────────────────────────────────────

    def check_targets(self, az: float | None = None, el: float | None = None) -> str | None:
        if az is not None and not (self.cfg.AZ_MIN_ANGLE - 1e-9 <= az <= self.cfg.AZ_MAX_ANGLE + 1e-9):
            return f"Azimuth target must be between {self.cfg.AZ_MIN_ANGLE:g}° and {self.cfg.AZ_MAX_ANGLE:g}°."
        if el is not None and not (self.cfg.EL_MIN_ANGLE - 1e-9 <= el <= self.cfg.EL_MAX_ANGLE + 1e-9):
            return f"Elevation target must be between {self.cfg.EL_MIN_ANGLE:g}° and {self.cfg.EL_MAX_ANGLE:g}°."
        return None

    def _plan_axis(self, axis: str, target: float | None, speed: float) -> tuple[int, float, float | None]:
        if target is None:
            return 0, 0.0, None
        spd = min(abs(int(float(speed))), self.max_rpm(axis))
        current = self.get_az_position() if axis == "az" else self.get_el_position()
        delta = float(target) - current
        if abs(delta) < self.cfg.POSITION_TOLERANCE or spd <= 0:
            return 0, 0.0, None
        rpm = spd if delta > 0 else -spd
        duration = self.calculate_duration(abs(delta), "azimuth" if axis == "az" else "elevation", spd)
        self.log(
            f"[PLAN] {axis.upper()} {current:.2f} -> {float(target):.2f} "
            f"({'forward' if delta > 0 else 'reverse'} {abs(delta):.2f} deg at {spd} RPM, {duration:.2f} s)"
        )
        return rpm, duration, float(target)

    def _move_to(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float | None = None,
        el_speed: float | None = None,
    ) -> float:
        az_spd = self.az_speed if az_speed is None else az_speed
        el_spd = self.el_speed if el_speed is None else el_speed
        az_rpm, az_t, az_end = self._plan_axis("az", az_target, az_spd)
        el_rpm, el_t, el_end = self._plan_axis("el", el_target, el_spd)
        self.start_move(az_rpm, el_rpm, az_t, el_t, az_end, el_end)
        return max(az_t, el_t)

    def go_to(
        self,
        az_target: float | None = None,
        el_target: float | None = None,
        az_speed: float | None = None,
        el_speed: float | None = None,
    ) -> None:
        threading.Thread(
            target=self._go_to_impl,
            args=(az_target, el_target, az_speed, el_speed),
            daemon=True,
        ).start()

    def _go_to_impl(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float | None = None,
        el_speed: float | None = None,
        label: str = "Move",
    ) -> None:
        err = self.check_targets(az_target, el_target)
        if err:
            self.latest_notification = "🛑 " + err
            return
        if az_target is not None and not self._ensure_homed_blocking():
            self.latest_notification = f"🛑 {label} aborted - azimuth homing failed"
            return
        self._move_to(az_target, el_target, az_speed, el_speed)

    # ── Timed Moves ──────────────────────────────────────────────────────────

    def start_move(
        self,
        az_rpm: int,
        el_rpm: int,
        az_time: float,
        el_time: float,
        az_end: float | None = None,
        el_end: float | None = None,
        az_dps: float | None = None,
        el_dps: float | None = None,
    ) -> None:
        if self.az_available and az_time > 0 and not self._az_move_blocked(az_rpm > 0):
            self._ensure_brake_released("az")
            self.set_speed(self.az_client, az_rpm)
            time.sleep(0.05)
            self.send_cmd(self.az_client, CMD_START)
            token = self._begin_az_tracking(az_rpm > 0, az_rpm, force_new=True, dps=az_dps)
            threading.Thread(
                target=self.stop_after,
                args=(self.az_client, az_time, "az", az_end, token),
                daemon=True,
            ).start()

        if self.el_available and el_time > 0 and not self._el_move_blocked(el_rpm > 0):
            self._ensure_brake_released("el")
            self.set_speed(self.el_client, el_rpm)
            time.sleep(0.05)
            self.send_cmd(self.el_client, CMD_START)
            token = self._begin_el_tracking(el_rpm > 0, el_rpm, force_new=True, dps=el_dps)
            threading.Thread(
                target=self.stop_after,
                args=(self.el_client, el_time, "el", el_end, token),
                daemon=True,
            ).start()

    def stop_after(
        self,
        client: Any,
        duration: float,
        axis: str | None = None,
        end_pos: float | None = None,
        token: dict[str, Any] | None = None,
    ) -> None:
        time.sleep(duration)
        if token is not None and not self._motion_is_current(axis or "", token):
            return
        self.send_cmd(client, CMD_STOP)
        if axis == "az":
            self._ensure_brake_engaged("az")
            self._stop_az_tracking(snap_to=end_pos, token=token)
        elif axis == "el":
            self._ensure_brake_engaged("el")
            self._stop_el_tracking(snap_to=end_pos, token=token)

    # ── Azimuth Homing ───────────────────────────────────────────────────────

    def _ensure_homed_blocking(self) -> bool:
        need_az = self.az_available and not self.az_homed
        if not need_az:
            while self._az_homing:
                time.sleep(0.1)
            return (not self.az_available) or self.az_homed

        self.latest_notification = "🏠 Azimuth not homed - homing before continuing..."
        self.home_azimuth(blocking=True)

        while self._az_homing:
            time.sleep(0.1)

        return (not self.az_available) or self.az_homed

    def home_azimuth(self, blocking: bool = False) -> None:
        if not self.az_available:
            self.log("[HOME] Azimuth not connected - cannot home.")
            self.latest_notification = "⚠️ Cannot home azimuth - not connected"
            return
        if self._az_homing:
            self.log("[HOME] Azimuth homing already in progress - ignoring extra request.")
            return
        if blocking:
            self._home_azimuth_impl()
        else:
            threading.Thread(target=self._home_azimuth_impl, daemon=True).start()

    def _home_start(self, forward: bool) -> bool:
        if self._az_move_blocked(forward):
            return False
        homing = min(self.cfg.AZ_HOMING_RPM, self.cfg.AZ_MAX_RPM)
        rpm = homing if forward else -homing
        self._ensure_brake_released("az")
        self.set_speed(self.az_client, rpm)
        time.sleep(0.05)
        self.send_cmd(self.az_client, CMD_START)
        self._begin_az_tracking(forward, rpm)
        return True

    def _seek_forward_end(self, timeout: float) -> bool:
        if not self._home_start(True):
            return False
        start = time.time()
        reached = False
        while time.time() - start < timeout:
            if not self.az_available:
                break
            if self.az_x3_active or self.az_x4_active:
                break
            _, x2, _, _ = self._read_az_sensor_bits()
            if x2 or self.az_x2_active:
                reached = True
                break
            time.sleep(self.cfg.LIMIT_POLL_INTERVAL)
        self.stop_azimuth()
        return reached

    def _home_azimuth_impl(self) -> None:
        self._az_homing = True
        self.az_homed = False
        timeout = 1.5 * (self.cfg.AZ_MAX_ANGLE - self.cfg.AZ_MIN_ANGLE) / max(0.001, self.az_deg_per_sec(self.cfg.AZ_HOMING_RPM))
        try:
            self.stop_azimuth()
            time.sleep(0.2)

            _, x2, _, _ = self._read_az_sensor_bits()
            if x2:
                self.log("[HOME] AZ: X2 already active - already at home end.")
            else:
                self.log("[HOME] AZ: seeking FORWARD for X2 (home end).")
                self.latest_notification = "🏠 Azimuth homing: moving forward to X2..."
                if not self._seek_forward_end(timeout):
                    self.log("[HOME] AZ: TIMEOUT / blocked - X2 not reached. Aborting homing.")
                    self.latest_notification = "🛑 Azimuth homing FAILED - X2 not reached"
                    return
                self.log("[HOME] AZ: Reached X2.")

            self._set_az_position(self.cfg.AZ_HOME_ANGLE)
            self.az_homed = True
            self.latest_notification = f"✅ Azimuth homed at X2 (position = {self.cfg.AZ_HOME_ANGLE:g}°)"
            self.log(f"[HOME] Azimuth homing complete - stopped at X2, position set to {self.cfg.AZ_HOME_ANGLE:g} deg.")
        finally:
            self._az_homing = False
            self.stop_azimuth()

    # ── Table Mode ───────────────────────────────────────────────────────────

    def check_table_edges(self, az: float | None = None, el: float | None = None) -> str | None:
        """Reject edge angles in table mode."""
        if az is not None and (
            abs(az - self.cfg.AZ_MAX_ANGLE) <= self.cfg.TABLE_EDGE_TOLERANCE
            or abs(az - self.cfg.AZ_MIN_ANGLE) <= self.cfg.TABLE_EDGE_TOLERANCE
        ):
            return (
                f"Azimuth {az:+g}° is the last edge angle. "
                "Please select a shorter angle and check the current position."
            )
        if el is not None and (
            abs(el - self.cfg.EL_MAX_ANGLE) <= self.cfg.TABLE_EDGE_TOLERANCE
            or abs(el - self.cfg.EL_MIN_ANGLE) <= self.cfg.TABLE_EDGE_TOLERANCE
        ):
            return (
                f"Elevation {el:+g}° is the last edge angle. "
                "Please select a shorter angle and check the current position."
            )
        return None

    def _table_plan_axis(self, axis: str, target: float | None, speed: float) -> tuple[int, float, float | None, float]:
        if target is None:
            return 0, 0.0, None, 0.0
        spd = min(abs(int(float(speed))), self.table_max_rpm(axis))
        current = self.get_az_position() if axis == "az" else self.get_el_position()
        delta = float(target) - current
        dps = self.table_az_deg_per_sec(spd) if axis == "az" else self.table_el_deg_per_sec(spd)
        if abs(delta) < self.cfg.POSITION_TOLERANCE or spd <= 0 or dps <= 0:
            return 0, 0.0, None, 0.0
        rpm = spd if delta > 0 else -spd
        duration = abs(delta) / dps
        self.log(
            f"[TABLE-PLAN] {axis.upper()} {current:.2f} -> {float(target):.2f} "
            f"({'forward' if delta > 0 else 'reverse'} {abs(delta):.2f} deg at {spd} RPM, {dps:.3f} deg/s, {duration:.2f} s)"
        )
        return rpm, duration, float(target), dps

    def _table_move_to(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float,
        el_speed: float,
    ) -> float:
        az_rpm, az_t, az_end, az_dps = self._table_plan_axis("az", az_target, az_speed)
        el_rpm, el_t, el_end, el_dps = self._table_plan_axis("el", el_target, el_speed)
        self.start_move(az_rpm, el_rpm, az_t, el_t, az_end, el_end, az_dps=az_dps, el_dps=el_dps)
        return max(az_t, el_t)

    def estimate_table_move(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float | None = None,
        el_speed: float | None = None,
    ) -> dict[str, float]:
        az_spd = self.table_az_speed if az_speed is None else az_speed
        el_spd = self.table_el_speed if el_speed is None else el_speed
        out = {"az": 0.0, "el": 0.0, "total": 0.0}
        try:
            if az_target is not None:
                dps = self.table_az_deg_per_sec(min(abs(int(float(az_spd))), self.cfg.TABLE_AZ_MAX_RPM))
                if dps > 0:
                    out["az"] = abs(float(az_target) - self.get_az_position()) / dps
            if el_target is not None:
                dps = self.table_el_deg_per_sec(min(abs(int(float(el_spd))), self.cfg.TABLE_EL_MAX_RPM))
                if dps > 0:
                    out["el"] = abs(float(el_target) - self.get_el_position()) / dps
        except (TypeError, ValueError):
            pass
        out["total"] = max(out["az"], out["el"])
        return out

    def table_motion(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float | None = None,
        el_speed: float | None = None,
    ) -> None:
        threading.Thread(
            target=self._table_motion_impl,
            args=(az_target, el_target, az_speed, el_speed),
            daemon=True,
        ).start()

    def _table_motion_impl(
        self,
        az_target: float | None,
        el_target: float | None,
        az_speed: float | None = None,
        el_speed: float | None = None,
    ) -> None:
        az_spd = self.table_az_speed if az_speed is None else az_speed
        el_spd = self.table_el_speed if el_speed is None else el_speed
        self.log(f"TABLE MODE -> AZ:{az_target} @ {az_spd} RPM, EL:{el_target} @ {el_spd} RPM")

        edge = self.check_table_edges(az_target, el_target)
        if edge:
            self.latest_notification = "🛑 " + edge
            return
        err = self.check_targets(az_target, el_target)
        if err:
            self.latest_notification = "🛑 " + err
            return
        if az_target is not None and not self._ensure_homed_blocking():
            self.latest_notification = "🛑 Table motion aborted - azimuth homing failed"
            return
        self._table_move_to(az_target, el_target, az_spd, el_spd)

    # ── Sequence Execution ───────────────────────────────────────────────────

    def run_sequence(self, steps: list[dict[str, Any]], is_loop: bool = False) -> None:
        self.sequence_steps = steps
        self.stop_sequence = False
        threading.Thread(target=self._run_sequence_gate, args=(steps, is_loop), daemon=True).start()

    def _run_sequence_gate(self, steps: list[dict[str, Any]], is_loop: bool) -> None:
        for i, s in enumerate(steps):
            err = self.check_targets(s.get("az_target"), s.get("el_target"))
            if err:
                self.latest_notification = f"🛑 Sequence step {i+1}: {err}"
                return
        if any(s.get("az_target") is not None for s in steps):
            if not self._ensure_homed_blocking():
                self.latest_notification = "🛑 Sequence aborted - azimuth homing failed"
                return
        self._run_sequence_thread(steps, is_loop)

    def _run_sequence_thread(self, steps: list[dict[str, Any]], is_loop: bool) -> None:
        while True:
            for i, step in enumerate(steps):
                if self.stop_sequence:
                    break
                self.execute_step(step)
                self.latest_notification = f"Sequence Step {i+1} Completed"
            if self.stop_sequence or not is_loop:
                break
        self.latest_notification = "Sequence Finished Successfully"

    def _wait(self, seconds: float) -> None:
        end = time.time() + seconds
        while time.time() < end and not self.stop_sequence:
            time.sleep(0.05)

    def execute_step(self, step: dict[str, Any]) -> None:
        az_target = step.get("az_target")
        el_target = step.get("el_target")
        duration = self._move_to(
            az_target,
            el_target,
            min(abs(int(float(step.get("az_speed", self.az_speed)))), self.cfg.AZ_MAX_RPM),
            min(abs(int(float(step.get("el_speed", self.el_speed)))), self.cfg.EL_MAX_RPM),
        )
        self._wait(duration + 0.5 if duration > 0 else 0.5)

    # ── Config Management ────────────────────────────────────────────────────

    def save_config(self, name: str, steps: list[dict[str, Any]]) -> None:
        configs: dict[str, Any] = {}
        if os.path.exists(self.cfg.CONFIG_FILE):
            try:
                with open(self.cfg.CONFIG_FILE, "r") as f:
                    configs = json.load(f)
            except Exception:
                configs = {}
        configs[name] = steps
        with open(self.cfg.CONFIG_FILE, "w") as f:
            json.dump(configs, f)

    def get_config_list(self) -> list[str]:
        if os.path.exists(self.cfg.CONFIG_FILE):
            try:
                with open(self.cfg.CONFIG_FILE, "r") as f:
                    return list(json.load(f).keys())
            except Exception:
                return []
        return []

    def load_config(self, name: str) -> list[dict[str, Any]]:
        if os.path.exists(self.cfg.CONFIG_FILE):
            try:
                with open(self.cfg.CONFIG_FILE, "r") as f:
                    configs = json.load(f)
                steps = configs.get(name, [])
                good = [s for s in steps if "az_target" in s and "el_target" in s]
                return good
            except Exception as e:
                self.log(f"[CONFIG] Error loading {name}: {e}")
        return []

    # ── Overall Status & Lifecycle ───────────────────────────────────────────

    def get_status(self) -> dict[str, Any]:
        pos = self.get_positions()
        ports = self.get_port_status()
        note = self.latest_notification
        self.latest_notification = None

        return {
            **pos,
            **ports,
            "table_az_speed": self.table_az_speed,
            "table_el_speed": self.table_el_speed,
            "az_brake_engaged": self._az_brake_engaged,
            "el_brake_engaged": self._el_brake_engaged,
            "message": note,
            "limits": {
                "az_min": self.cfg.AZ_MIN_ANGLE,
                "az_max": self.cfg.AZ_MAX_ANGLE,
                "az_home": self.cfg.AZ_HOME_ANGLE,
                "el_min": self.cfg.EL_MIN_ANGLE,
                "el_max": self.cfg.EL_MAX_ANGLE,
                "az_max_rpm": self.cfg.AZ_MAX_RPM,
                "el_max_rpm": self.cfg.EL_MAX_RPM,
                "table_az_max_rpm": self.cfg.TABLE_AZ_MAX_RPM,
                "table_el_max_rpm": self.cfg.TABLE_EL_MAX_RPM,
            },
        }

    def shutdown(self) -> None:
        """Safely stop motion, disable drives, and stop background threads."""
        self._is_running = False
        try:
            self.stop_all_motion()
        except Exception:
            pass
        for client in (self.az_client, self.el_client):
            if client:
                try:
                    client.close()
                except Exception:
                    pass
        self.az_available = False
        self.el_available = False
        self.log("[CONTROLLER] Dual-Axis APU shutdown complete.")
