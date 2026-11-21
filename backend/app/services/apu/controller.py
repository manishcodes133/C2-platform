"""APU-100KG positioner controller (Moons' M54S drive, 100:1 gearbox, LEC315 compass).

Implements the behaviour described in the "APU 100 Technical Integration Guide":
  * one poll thread reads registers 0-11 (alarm, status, inputs, encoder) in a
    single Modbus transaction so every X1/X2 edge is stamped with the encoder
    count of the same snapshot (section 4);
  * homing jogs toward + until X1 switches ON and latches that count as
    HOME_ANGLE_DEG (section 5);
  * absolute moves are recomputed from the live encoder with an optional slow
    trim (section 6);
  * jog, X2 limit stop, brake sequencing on Y2, STOP and alarms (section 7).

Each command runs in its own worker thread; only one command at a time.
"""

from __future__ import annotations

import atexit
import logging
import queue
import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

import serial
import serial.tools.list_ports

from .config import APUConfig
from .lec315 import CompassReader
from .modbus_rtu import ModbusRTUClient, parse_network_port

logger = logging.getLogger(__name__)

# ── Register map (protocol address = manual register − 40001) ────────────────
R_ALARM = 0
R_STATUS = 2
R_IS = 5
R_EP = 10
R_CMD = 124
R_JA = 338  # JA, JL, JS consecutive
R_AC = 344  # AC, DE, VE, DI consecutive
R_JT = 382
R_KJ = 384
R_EG = 408

# ── Opcodes written to register 124 ──────────────────────────────────────────
OP_ENABLE = 0x9F
OP_DISABLE = 0x9E
OP_ALARM_RESET = 0xBA
OP_MOVE_REL = 0x66
OP_STOP = 0xE1
OP_JOG_START = 0x96
OP_JOG_STOP = 0xD8
OP_SET_OUTPUT = 0x8B

# ── Status bits ──────────────────────────────────────────────────────────────
ST_ENABLED = 1 << 0
ST_FAULT = 1 << 2
ST_MOVING = 1 << 4

POSITION_LOST_MASK = 0x17000000  # alarm bits 24, 25, 26, 28
BRAKE_OUTPUT = "2"
END_TOL = 0.02

ALARM_NAMES = {
    0: "Position error too big", 1: "CCW limit input", 2: "CW limit input", 3: "Overheating",
    4: "Internal error", 5: "Supply voltage out of range", 7: "Overcurrent",
    9: "Encoder not connected", 10: "Communication abnormality", 12: "Discharge failure",
    13: "Motor overload", 16: "Main power phase missing", 17: "STO active", 19: "Overspeed",
    20: "Undervoltage", 21: "Emergency stop", 24: "Absolute encoder battery low",
    25: "Absolute position lost", 26: "Absolute position overflow", 27: "RS485 bus interrupted",
    28: "Absolute encoder multi-turn error", 29: "Abnormal motor operation",
}


def alarm_names(word: int) -> list[str]:
    return [ALARM_NAMES.get(bit, f"Alarm bit {bit}") for bit in range(32) if word & (1 << bit)]


def list_serial_ports() -> list[dict[str, str]]:
    return [{"device": p.device, "description": p.description} for p in serial.tools.list_ports.comports()]


class APURefusal(Exception):
    """A command rejected before it started (shown to the operator)."""

    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


@dataclass
class SensorEvent:
    input: str  # "X1" or "X2"
    on: bool
    ep: int
    t: float


class APUController:
    def __init__(self, cfg: APUConfig | None = None):
        self.cfg = cfg or APUConfig.from_env()
        self.dir_sign = -1 if self.cfg.INVERT_DIRECTION else 1

        self._client: ModbusRTUClient | None = None
        self.port = self.cfg.PORT
        self.baudrate = self.cfg.BAUDRATE
        self.slave = self.cfg.SLAVE_ID
        self.eg = self.cfg.DEFAULT_EG
        self.connected = False
        self.comm_ok = False

        # Live drive data (written by the poll thread)
        self.alarm_word = 0
        self.status_word = 0
        self.raw_counts: int | None = None
        self.x1: bool | None = None
        self.x2: bool | None = None
        self.velocity_dps = 0.0
        self._last_snap_t: float | None = None
        self._snap_seq = 0
        self._snap_cond = threading.Condition()
        self._use_block_read = True
        self._block_failures = 0

        # Position reference
        self.zero_counts: int | None = None
        self.homed = False
        self.home_source: str | None = None

        # Command state
        self.state = "IDLE"
        self._busy = False
        self._cmd_lock = threading.Lock()
        self._stop_flag = threading.Event()
        self._events: queue.Queue[SensorEvent] = queue.Queue()
        self.target: float | None = None
        self.brake_engaged: bool | None = None
        self._smoothing_off = False

        # Diagnostics
        self.last_result: dict | None = None
        self.limit_trigger: dict | None = None
        self.last_home_cross: dict | None = None
        self.x1_trip_ep: int | None = None   # encoder count when X1 last turned ON
        self.x2_trip_ep: int | None = None   # encoder count when X2 last turned ON
        self._log: deque[dict] = deque(maxlen=50)
        self._log_seq = 0

        self.compass: CompassReader | None = None

        self._poll_alive = threading.Event()
        self._poll_alive.set()
        self._poll_thread = threading.Thread(target=self._poll_loop, name="apu-poll", daemon=True)
        self._poll_thread.start()
        atexit.register(self.shutdown)

    # ── Conversion (section 4.2) ─────────────────────────────────────────────
    @property
    def counts_per_turn(self) -> float:
        return self.eg * self.cfg.GEAR_RATIO

    @property
    def max_dps(self) -> float:
        return self.cfg.MAX_RPM * 6.0 / self.cfg.GEAR_RATIO

    def dps_to_rpm(self, dps: float) -> float:
        return dps * self.cfg.GEAR_RATIO / 6.0

    def angle_of(self, counts: int) -> float:
        assert self.zero_counts is not None
        return self.dir_sign * (counts - self.zero_counts) / self.counts_per_turn * 360.0

    def counts_of(self, angle: float) -> int:
        assert self.zero_counts is not None
        return round(self.zero_counts + self.dir_sign * angle / 360.0 * self.counts_per_turn)

    @property
    def angle(self) -> float | None:
        if not self.homed or self.raw_counts is None or self.zero_counts is None:
            return None
        return self.angle_of(self.raw_counts)

    # ── Notifications ────────────────────────────────────────────────────────
    def _notify(self, text: str, level: str = "info") -> None:
        self._log_seq += 1
        self._log.append({"seq": self._log_seq, "time": time.time(), "level": level, "text": text})
        log = logger.warning if level in ("warning", "error") else logger.info
        log("[APU] %s", text)

    # ── Modbus helpers ───────────────────────────────────────────────────────
    def _to_u32(self, a: int, b: int) -> int:
        return (a << 16 | b) if self.cfg.WORD_ORDER_HIGH_FIRST else (b << 16 | a)

    def _to_i32(self, a: int, b: int) -> int:
        v = self._to_u32(a, b)
        return v - (1 << 32) if v & 0x80000000 else v

    def _split32(self, v: int) -> list[int]:
        v &= 0xFFFFFFFF
        hi, lo = v >> 16, v & 0xFFFF
        return [hi, lo] if self.cfg.WORD_ORDER_HIGH_FIRST else [lo, hi]

    def _read(self, addr: int, n: int) -> list[int] | None:
        client = self._client
        return client.read_holding(addr, n) if client else None

    def _write(self, addr: int, values: list[int]) -> bool:
        client = self._client
        return client.write_multiple(addr, values) if client else False

    def _write_block(self, addr: int, values32: list[int]) -> bool:
        flat = [w for v in values32 for w in self._split32(v)]
        if self._write(addr, flat):
            return True
        return all(self._write(addr + 2 * i, self._split32(v)) for i, v in enumerate(values32))

    def _op(self, code: int, *params: int) -> bool:
        return self._write(R_CMD, [code, *params])

    # ── Poll thread (section 4.1) ────────────────────────────────────────────
    def _poll_loop(self) -> None:
        failures = 0
        while self._poll_alive.is_set():
            if not self.connected or self._client is None:
                time.sleep(0.1)
                continue
            snap = self._snapshot()
            if snap is None:
                failures += 1
                if failures >= 3 and self.comm_ok:
                    self.comm_ok = False
                    self._notify("Communication with the drive lost", "error")
                time.sleep(0.05)
                continue
            if not self.comm_ok:
                self._notify("Communication with the drive OK")
            failures = 0
            self.comm_ok = True
            try:
                self._apply_snapshot(*snap)
            except Exception:  # noqa: BLE001
                logger.exception("APU snapshot handling failed")
            time.sleep(self.cfg.SENSOR_POLL_SLEEP)

    def _snapshot(self) -> tuple[int, int, int, int] | None:
        if self._use_block_read:
            regs = self._read(0, 12)
            if regs is not None and len(regs) >= 12:
                self._block_failures = 0
                return (self._to_u32(regs[0], regs[1]), self._to_u32(regs[2], regs[3]),
                        regs[5], self._to_i32(regs[10], regs[11]))
        alarm = self._read(R_ALARM, 2)
        status = self._read(R_STATUS, 2)
        inputs = self._read(R_IS, 1)
        ep = self._read(R_EP, 2)
        if not alarm or len(alarm) < 2 or not status or len(status) < 2 or not inputs or not ep or len(ep) < 2:
            return None
        if self._use_block_read:
            self._block_failures += 1
            if self._block_failures >= 3:
                self._use_block_read = False
                self._notify("Drive does not support the 12-register block read - using separate reads", "warning")
        return self._to_u32(alarm[0], alarm[1]), self._to_u32(status[0], status[1]), inputs[0], self._to_i32(ep[0], ep[1])

    def _apply_snapshot(self, alarm: int, status: int, is_word: int, ep: int) -> None:
        now = time.monotonic()
        prev_ep, prev_t = self.raw_counts, self._last_snap_t
        with self._snap_cond:
            self.alarm_word, self.status_word, self.raw_counts = alarm, status, ep
            self._last_snap_t = now
            self._snap_seq += 1
            self._snap_cond.notify_all()

        if prev_ep is not None and prev_t is not None and now > prev_t:
            inst = self.dir_sign * (ep - prev_ep) / self.counts_per_turn * 360.0 / (now - prev_t)
            self.velocity_dps = 0.6 * self.velocity_dps + 0.4 * inst
            if not status & ST_MOVING and abs(self.velocity_dps) < 0.01:
                self.velocity_dps = 0.0

        if self.homed and alarm & POSITION_LOST_MASK:
            self.homed = False
            self.home_source = None
            self._notify("Encoder position lost - HOME again", "error")

        self._handle_inputs(is_word, ep, prev_ep)

    def _handle_inputs(self, word: int, ep: int, prev_ep: int | None) -> None:
        # Each sensor can be wired active-low (NPN, value 0) or active-high (PNP, value 1)
        x1 = (word & 1) == self.cfg.X1_ACTIVE_BIT_VALUE
        x2 = ((word >> 1) & 1) == self.cfg.X2_ACTIVE_BIT_VALUE
        prev_x1, prev_x2 = self.x1, self.x2
        self.x1, self.x2 = x1, x2
        if prev_x1 is None:
            return
        t = time.time()

        if x1 != prev_x1:
            self._events.put(SensorEvent("X1", x1, ep, t))
            moving_plus = prev_ep is not None and self.dir_sign * (ep - prev_ep) > 0
            if x1:
                self.x1_trip_ep = ep   # latch every X1 ON edge (home-end sensor)
                if self.homed and self.state != "HOMING" and moving_plus:
                    self._drift_check(ep, t)

        if x2 != prev_x2:
            self._events.put(SensorEvent("X2", x2, ep, t))
            if x2:
                self.x2_trip_ep = ep   # latch every X2 ON edge (negative-limit sensor)
                if self.cfg.LIMIT_STOPS_MOTION and self.state in ("MOVING", "JOGGING"):
                    self._limit_trip(ep)

    def _drift_check(self, ep: int, t: float) -> None:
        """Section 5.6: X1 crossed toward + must appear at about the home angle."""
        seen = self.angle_of(ep)
        deviation = seen - self.cfg.HOME_ANGLE_DEG
        allowance = abs(self.velocity_dps) * 0.1
        warning = abs(deviation) > self.cfg.HOME_DRIFT_WARN_DEG + allowance
        self.last_home_cross = {"angle": round(seen, 3), "deviation": round(deviation, 3), "time": t, "warning": warning}
        if warning:
            self._notify(f"Position drift: X1 seen at {seen:+.2f}° (expected {self.cfg.HOME_ANGLE_DEG:+.1f}°) - HOME again",
                         "warning")

    def _limit_trip(self, ep: int) -> None:
        """X2 ON during motion: stop the motor immediately (negative-limit hard stop)."""
        self._stop_flag.set()
        self._op(OP_STOP)
        angle = self.angle_of(ep) if self.zero_counts is not None else None
        self.limit_trigger = {
            "sensor": "X2",
            "angle": angle,
            "ep": ep,
            "time": time.time(),
            "activity": self.state,
        }
        where = f"{angle:+.2f}°" if angle is not None else "unknown angle"
        self._notify(f"Limit sensor X2 ON at {where} - motor STOPPED", "warning")

    def _drain_events(self) -> None:
        while True:
            try:
                self._events.get_nowait()
            except queue.Empty:
                return

    # ── Status helpers ───────────────────────────────────────────────────────
    def _fresh_status(self, timeout: float = 0.5) -> int | None:
        with self._snap_cond:
            seq = self._snap_seq
            if not self._snap_cond.wait_for(lambda: self._snap_seq > seq, timeout):
                return None
            return self.status_word

    def _wait_not_moving(self, timeout: float = 2.0) -> bool:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            st = self._fresh_status()
            if st is not None and not st & ST_MOVING:
                return True
        return False

    # ── Servo, brake and alarms (section 7.4 / 7.6) ──────────────────────────
    def _ensure_smoothing_off(self) -> None:
        if not self._smoothing_off:
            self._write_block(R_JT, [0])
            self._write_block(R_KJ, [0])
            self._smoothing_off = True

    def _ensure_enabled(self) -> str | None:
        """Prepare for motion. Returns an error message, or None when ready."""
        st = self._fresh_status()
        if st is None:
            return "No status from the drive"
        if st & ST_FAULT:
            self._op(OP_ALARM_RESET)
            time.sleep(0.1)
            st = self._fresh_status()
            if st is None or st & ST_FAULT:
                names = ", ".join(alarm_names(self.alarm_word)) or "unknown"
                return f"Drive fault: {names}"
        if not st & ST_ENABLED:
            self._op(OP_ENABLE)
            deadline = time.monotonic() + 2.0
            while time.monotonic() < deadline:
                st = self._fresh_status()
                if st is not None and st & ST_ENABLED:
                    break
            else:
                return "Servo did not enable"
        self._ensure_smoothing_off()
        if not self._release_brake():
            return "Cannot release the brake (Y2) - check that Y2 is a plain output in Luna"
        return None

    def _brake(self, engage: bool) -> bool:
        ok = self._op(OP_SET_OUTPUT, ord(BRAKE_OUTPUT), ord("L" if engage else "H"))
        if ok:
            self.brake_engaged = engage
        return ok

    def _release_brake(self) -> bool:
        for _ in range(3):
            if self._brake(False):
                time.sleep(self.cfg.BRAKE_RELEASE_DELAY)
                return True
            time.sleep(0.05)
        return False

    def _engage_brake(self) -> bool:
        """Never close the brake on a moving shaft."""
        self._wait_not_moving(2.0)
        for _ in range(3):
            if self._brake(True):
                if self.cfg.SERVO_OFF_ON_IDLE:
                    self._op(OP_DISABLE)
                return True
            time.sleep(0.05)
        self._notify("Brake could not be engaged - servo left enabled", "warning")
        return False

    def _halt(self) -> None:
        self._op(OP_STOP)
        self._op(OP_JOG_STOP)
        self._wait_not_moving(2.0)

    # ── Command framework ────────────────────────────────────────────────────
    def _require_ready(self, need_homed: bool = True) -> None:
        if not self.connected:
            raise APURefusal("not_connected", "APU drive is not connected")
        if not self.comm_ok:
            raise APURefusal("no_comm", "APU drive is not answering")
        if need_homed and not self.homed:
            raise APURefusal("not_homed", "APU is not homed - press HOME first")

    def _begin(self, state: str) -> None:
        with self._cmd_lock:
            if self._busy:
                raise APURefusal("busy", "Busy - press STOP first")
            self._busy = True
            self.state = state
            self._stop_flag.clear()
            self.limit_trigger = None

    def _finish(self) -> None:
        try:
            if self.connected:
                self._engage_brake()
        finally:
            self.state = "IDLE"
            self.target = None
            self._busy = False

    def _spawn(self, fn, *args) -> None:
        def runner():
            try:
                fn(*args)
            except Exception as exc:  # noqa: BLE001
                logger.exception("APU worker failed")
                self._notify(f"Command failed: {exc}", "error")
            finally:
                self._finish()
        threading.Thread(target=runner, name=f"apu-{fn.__name__}", daemon=True).start()

    def _check_speed(self, dps: float | None, default: float) -> float:
        dps = default if dps is None else float(dps)
        if dps <= 0:
            raise APURefusal("bad_speed", "Speed must be above 0")
        return min(dps, self.max_dps)

    def _limit_block(self, cur: float, sign: int) -> str | None:
        if sign > 0 and cur >= self.cfg.ANGLE_MAX_DEG - END_TOL:
            return f"Already at the + end ({self.cfg.ANGLE_MAX_DEG:+.1f}°)"
        if sign < 0 and cur <= self.cfg.ANGLE_MIN_DEG + END_TOL:
            return f"Already at the − end ({self.cfg.ANGLE_MIN_DEG:+.1f}°)"
        if sign < 0 and self.x2:
            return "Limit sensor X2 is ON - only moves toward + are allowed"
        return None

    # ── Connection ───────────────────────────────────────────────────────────
    def connect(self, port: str | None = None, baudrate: int | None = None, slave: int | None = None, host: str | None = None) -> dict:
        if self._busy:
            raise APURefusal("busy", "Busy - press STOP first")
        if host and host.strip():
            h = host.strip()
            port = f"{h}:{port}" if port and not parse_network_port(str(port)) else (port or h)
        port = str(port or self.port).strip()
        baudrate = int(baudrate or self.baudrate)
        slave = int(slave or self.slave)
        if self.compass and self.compass.port.upper() == port.upper():
            raise APURefusal("port_in_use", f"{port} is used by the compass")

        self.disconnect()
        client = ModbusRTUClient(port, baudrate, slave)
        try:
            client.open()
        except (serial.SerialException, OSError, TimeoutError, Exception) as exc:
            raise APURefusal("port_error", f"Cannot open {port}: {exc}") from exc
        regs = client.read_holding(R_EG, 2)
        if not regs or len(regs) < 2:
            client.close()
            raise APURefusal("no_answer", f"{port} opened but the drive did not answer - "
                                          f"check baud rate ({baudrate}) and slave ID ({slave})")
        eg = self._to_i32(regs[0], regs[1])
        self.eg = eg if 200 <= eg <= 131072 else self.cfg.DEFAULT_EG

        self.port, self.baudrate, self.slave = port, baudrate, slave
        self.homed, self.home_source, self.zero_counts = False, None, None
        self.x1 = self.x2 = None
        self.x1_trip_ep = self.x2_trip_ep = None
        self.raw_counts = None
        self._smoothing_off = False
        self._use_block_read, self._block_failures = True, 0
        self._client = client
        self.connected = True
        self.comm_ok = True
        self._fresh_status(1.0)
        self._engage_brake()
        conn_kind = "TCP" if parse_network_port(port) else "serial"
        self._notify(f"Connected to drive on {port} ({conn_kind}, baud {baudrate}, slave {slave}, EG {self.eg})")
        return self.get_status()

    def disconnect(self) -> None:
        if self._busy:
            raise APURefusal("busy", "Busy - press STOP first")
        if self._client is None:
            return
        if self.comm_ok:
            self._halt()
            self._brake(True)
        self.connected = False
        self.comm_ok = False
        self.homed = False
        self._client.close()
        self._client = None
        self._notify("Drive disconnected")

    def shutdown(self) -> None:
        """Program exit: STOP, then brake engaged."""
        self._stop_flag.set()
        try:
            if self.connected and self._client is not None:
                self._op(OP_STOP)
                self._op(OP_JOG_STOP)
                self._wait_not_moving(1.0)
                self._brake(True)
        finally:
            self._poll_alive.clear()
            if self._client is not None:
                self._client.close()
            self._client = None
            self.connected = False
            if self.compass:
                self.compass.stop()
                self.compass = None

    # ── Homing (section 5) ───────────────────────────────────────────────────
    def home(self, rpm: float | None = None) -> None:
        rpm = self.cfg.HOME_RPM if rpm is None else float(rpm)
        if rpm <= 0 or rpm > self.cfg.MAX_RPM:
            raise APURefusal("bad_speed", f"Homing speed must be between 0 and {self.cfg.MAX_RPM:.0f} rpm")
        self._require_ready(need_homed=False)
        self._begin("HOMING")
        self.homed, self.home_source = False, "homing"
        self._spawn(self._home_thread, rpm)

    def _home_thread(self, rpm: float) -> None:
        try:
            if self.x1 is None or self.raw_counts is None:
                self._notify("Homing aborted: no sensor data from the drive", "error")
                return
            self._drain_events()
            if self.x1:
                self._latch_home(self.raw_counts)
                self._notify("Homing done - already at home sensor X1")
                return
            # X2 already ON at the start means the APU is sitting at the negative limit
            if self.x2:
                self._notify("HOMING FAILED: limit sensor X2 is already ON at start - "
                             "check INVERT_DIRECTION or sensor wiring", "error")
                return
            err = self._ensure_enabled()
            if err:
                self._notify(f"Homing aborted: {err}", "error")
                return
            dps = rpm * 6.0 / self.cfg.GEAR_RATIO
            ref_ep = self.raw_counts
            self._drain_events()
            self._start_jog(+1, dps)
            timeout = self.cfg.HOME_MAX_TRAVEL_DEG / dps * 1.5 + 5.0
            ev, reason = self._wait_event({"X1", "X2"}, True, ref_ep, timeout)
            self._halt()
            if ev is not None and ev.input == "X1":
                self._latch_home(ev.ep)
                past = self.angle_of(self.raw_counts) - self.cfg.HOME_ANGLE_DEG
                self._notify(f"Homing done - home {self.cfg.HOME_ANGLE_DEG:+.1f}°, "
                             f"stopped {past:.2f}° past the X1 edge")
            elif ev is not None and ev.input == "X2":
                # X2 (negative-limit) tripped while searching toward +: wiring / direction error
                self._notify("HOMING FAILED: limit sensor X2 reached before home sensor X1 - "
                             "check INVERT_DIRECTION or sensor wiring", "error")
            else:
                self._notify(reason, "warning" if reason == "Homing stopped" else "error")
        finally:
            if not self.homed:
                self.home_source = None

    def _wait_event(self, inputs: set[str], on_state: bool, ref_ep: int,
                    timeout: float) -> tuple[SensorEvent | None, str]:
        deadline = time.monotonic() + timeout
        while True:
            if self._stop_flag.is_set():
                return None, "Homing stopped"
            try:
                ev = self._events.get(timeout=0.02)
                if ev.input in inputs and ev.on == on_state:
                    return ev, ""
            except queue.Empty:
                pass
            if self.status_word & ST_FAULT:
                return None, f"Homing aborted: drive fault ({', '.join(alarm_names(self.alarm_word)) or 'unknown'})"
            if not self.comm_ok:
                return None, "Homing aborted: communication with the drive lost"
            travel = abs((self.raw_counts or ref_ep) - ref_ep) / self.counts_per_turn * 360.0
            if travel > self.cfg.HOME_MAX_TRAVEL_DEG:
                return None, f"Homing aborted: travelled {travel:.0f}° without finding a sensor"
            if time.monotonic() > deadline:
                return None, "Homing timed out"

    def _latch_home(self, ep: int) -> None:
        self.zero_counts = round(ep - self.dir_sign * self.cfg.HOME_ANGLE_DEG / 360.0 * self.counts_per_turn)
        self.homed = True
        self.home_source = "sensor"
        self.last_home_cross = None

    # ── Moves (section 6) ────────────────────────────────────────────────────
    def goto(self, target_deg: float, dps: float | None = None) -> None:
        self._require_ready()
        dps = self._check_speed(dps, self.cfg.DEFAULT_DPS)
        amin, amax = self.cfg.ANGLE_MIN_DEG, self.cfg.ANGLE_MAX_DEG
        target = float(target_deg)
        cur = self.angle
        assert cur is not None
        block = self._limit_block(cur, 1 if target > cur else -1 if target < cur else 0)
        if block:
            raise APURefusal("limit", block)
        if not amin - END_TOL <= target <= amax + END_TOL:
            alt = next((a for a in (target - 360.0, target + 360.0) if amin <= a <= amax), None)
            hint = f" - the same direction is {alt:+.1f}°" if alt is not None else ""
            raise APURefusal("out_of_range", f"{target:+.1f}° is beyond the APU limit "
                                             f"({amin:+.1f}° … {amax:+.1f}°){hint}",
                             {"min": amin, "max": amax, "equivalent": alt})
        target = min(max(target, amin), amax)
        self._begin("MOVING")
        self.target = target
        self._spawn(self._goto_thread, target, dps)

    def move_by(self, delta_deg: float, dps: float | None = None) -> None:
        self._require_ready()
        cur = self.angle
        assert cur is not None
        self.goto(cur + float(delta_deg), dps)

    def _goto_thread(self, target: float, dps: float) -> None:
        err = self._ensure_enabled()
        if err:
            self._notify(f"Move aborted: {err}", "error")
            return
        self._move_to_angle(target, dps)

    def _move_to_angle(self, target: float, dps: float) -> None:
        target_counts = self.counts_of(target)
        outcome = self._run_relative((target_counts - self.raw_counts) / self.eg, self.dps_to_rpm(dps))
        time.sleep(0.05)
        self._fresh_status()
        if outcome == "done":
            err_motor_deg = (target_counts - self.raw_counts) / self.eg * 360.0
            if abs(err_motor_deg) > self.cfg.POSITION_TOLERANCE_MOTOR_DEG:
                outcome = self._run_relative((target_counts - self.raw_counts) / self.eg, self.cfg.TRIM_RPM)
                time.sleep(0.05)
                self._fresh_status()

        final = self.angle_of(self.raw_counts)
        error = final - target
        self.last_result = {"target": target, "final": round(final, 3), "error": round(error, 3),
                            "outcome": outcome, "time": time.time()}
        if outcome == "done":
            self._notify(f"Arrived at {final:+.3f}° (error {error:+.3f}°)")
        elif outcome == "limit":
            at_min_end = target <= self.cfg.ANGLE_MIN_DEG + self.cfg.LIMIT_ARRIVAL_TOL_DEG
            if at_min_end and abs(error) <= self.cfg.LIMIT_ARRIVAL_TOL_DEG:
                self.last_result["outcome"] = "done"
                self._notify(f"Arrived at the − end (X2) at {final:+.3f}°")
        elif outcome == "stopped":
            self._notify(f"Move stopped at {final:+.3f}°", "warning")
        elif outcome == "fault":
            self._notify(f"Move aborted: drive fault ({', '.join(alarm_names(self.alarm_word)) or 'unknown'})", "error")
        elif outcome == "timeout":
            self._notify(f"Move timed out at {final:+.3f}°", "error")
        else:
            self._notify("Move aborted: communication with the drive lost", "error")

    def _run_relative(self, motor_rot: float, rpm: float) -> str:
        """Section 6.3 steps 4-6. Returns done / stopped / limit / fault / timeout / comm."""
        distance = round(motor_rot * self.eg)
        if distance == 0:
            return "done"
        acc = self.cfg.SUDDEN_ACCEL
        if not self._write_block(R_AC, [acc, acc, round(rpm * 4), distance]) or not self._op(OP_MOVE_REL):
            return "comm"
        expected = abs(motor_rot) / (rpm / 60.0)
        deadline = time.monotonic() + expected * 1.3 + 8.0
        t0 = time.monotonic()
        started = False
        while True:
            if self._stop_flag.is_set():
                self._halt()
                return "limit" if self.limit_trigger else "stopped"
            st = self._fresh_status()
            if st is None:
                if not self.comm_ok:
                    return "comm"
                continue
            if st & ST_FAULT:
                self._halt()
                return "fault"
            if st & ST_MOVING:
                started = True
            elif started or time.monotonic() - t0 > 0.3:
                return "done"
            if time.monotonic() > deadline:
                self._halt()
                return "timeout"

    # ── Jog (section 7.1) ────────────────────────────────────────────────────
    def jog(self, direction: int, dps: float | None = None) -> None:
        self._require_ready()
        sign = 1 if direction > 0 else -1
        dps = self._check_speed(dps, self.cfg.JOG_DPS)
        cur = self.angle
        assert cur is not None
        block = self._limit_block(cur, sign)
        if block:
            raise APURefusal("limit", block)
        self._begin("JOGGING")
        self.target = self.cfg.ANGLE_MAX_DEG if sign > 0 else self.cfg.ANGLE_MIN_DEG
        self._spawn(self._jog_thread, sign, dps)

    def _start_jog(self, sign: int, dps: float) -> None:
        acc = self.cfg.SUDDEN_ACCEL
        speed = round(self.dps_to_rpm(dps) * 4) * sign * self.dir_sign
        self._write_block(R_JA, [acc, acc, speed])
        self._op(OP_JOG_START)

    def _jog_thread(self, sign: int, dps: float) -> None:
        err = self._ensure_enabled()
        if err:
            self._notify(f"Jog aborted: {err}", "error")
            return
        self._start_jog(sign, dps)
        try:
            while not self._stop_flag.is_set():
                ang = self.angle
                if ang is None or not self.comm_ok or self.status_word & ST_FAULT:
                    self._notify("Jog aborted: drive fault or communication lost", "error")
                    break
                # Stop early by the distance covered during the bus round-trip of the STOP command
                lead = END_TOL + abs(self.velocity_dps) * 0.05
                if (sign > 0 and ang >= self.cfg.ANGLE_MAX_DEG - lead) or \
                        (sign < 0 and ang <= self.cfg.ANGLE_MIN_DEG + lead):
                    self._notify(f"Jog reached the soft limit at {ang:+.2f}°")
                    break
                time.sleep(0.01)
        finally:
            self._halt()
        ang = self.angle
        if ang is not None:
            self._notify(f"Jog ended at {ang:+.3f}°")

    # ── Stop / brake / alarm (sections 7.4 - 7.6) ────────────────────────────
    def stop(self) -> None:
        self._stop_flag.set()
        if not self.connected:
            raise APURefusal("not_connected", "APU drive is not connected")
        self._halt()
        if not self._busy:
            self._engage_brake()
        self._notify("STOP - brake engaged", "warning")

    def brake_manual(self, engage: bool) -> None:
        self._require_ready(need_homed=False)
        if self._busy:
            raise APURefusal("busy", "Brake can only be switched while the APU is idle")
        ok = self._engage_brake() if engage else self._release_brake()
        if not ok:
            raise APURefusal("brake", "The drive refused the brake command")
        self._notify("Brake engaged" if engage else "Brake released")

    def reset_alarm(self) -> None:
        self._require_ready(need_homed=False)
        if self._busy:
            raise APURefusal("busy", "Busy - press STOP first")
        self._op(OP_ALARM_RESET)
        self._notify("Alarm reset sent")

    # ── Compass (read-only heading display) ──────────────────────────────────
    def compass_connect(self, port: str, baud: int | None = None, addr: int | None = None) -> None:
        port = port.strip()
        if self.connected and port.upper() == self.port.upper():
            raise APURefusal("port_in_use", "The compass needs its own serial adapter - this is the drive's port")
        self.compass_disconnect()
        reader = CompassReader(port, int(baud or self.cfg.COMPASS_BAUD),
                               int(addr if addr is not None else self.cfg.COMPASS_ADDR))
        try:
            reader.start()
        except (serial.SerialException, OSError) as exc:
            raise APURefusal("port_error", f"Cannot open compass port {port}: {exc}") from exc
        self.compass = reader
        self._notify(f"Compass connected on {port}")

    def compass_disconnect(self) -> None:
        if self.compass:
            self.compass.stop()
            self.compass = None
            self._notify("Compass disconnected")

    # ── Status (section 9.1) ─────────────────────────────────────────────────
    def get_status(self) -> dict[str, Any]:
        angle = self.angle
        st = self.status_word
        motor_rot = None
        if self.raw_counts is not None and self.zero_counts is not None:
            motor_rot = (self.raw_counts - self.zero_counts) / self.eg
        conn_type = "tcp" if parse_network_port(self.port) else "serial"
        return {
            "mode": "hardware",
            "status": "CONNECTED" if self.connected else "DISCONNECTED",
            "connected": self.connected,
            "connection_type": conn_type,
            "comm_ok": self.comm_ok,
            "port": self.port,
            "baudrate": self.baudrate,
            "slave": self.slave,
            "eg": self.eg,
            "homed": self.homed,
            "home_source": self.home_source,
            "state": self.state,
            "busy": self._busy,
            "angle": round(angle, 3) if angle is not None else None,
            "raw_counts": self.raw_counts,
            "motor_rot": round(motor_rot, 4) if motor_rot is not None else None,
            "target": self.target,
            "velocity_dps": round(self.velocity_dps, 2) if self.connected else 0.0,
            "limits": {
                "min": self.cfg.ANGLE_MIN_DEG,
                "max": self.cfg.ANGLE_MAX_DEG,
                "home_angle": self.cfg.HOME_ANGLE_DEG,
            },
            "speed": {
                "default_dps": self.cfg.DEFAULT_DPS,
                "jog_dps": self.cfg.JOG_DPS,
                "home_rpm": self.cfg.HOME_RPM,
                "max_dps": self.max_dps,
                "rpm_per_dps": self.cfg.GEAR_RATIO / 6.0,
            },
            "sensors": {
                "x1": {
                    "active": self.x1,
                    "label": "home/positive-limit",
                    "trip_ep": self.x1_trip_ep,
                    "trip_angle": (round(self.angle_of(self.x1_trip_ep), 3)
                                   if self.x1_trip_ep is not None and self.zero_counts is not None
                                   else None),
                },
                "x2": {
                    "active": self.x2,
                    "label": "negative-limit",
                    "trip_ep": self.x2_trip_ep,
                    "trip_angle": (round(self.angle_of(self.x2_trip_ep), 3)
                                   if self.x2_trip_ep is not None and self.zero_counts is not None
                                   else None),
                },
                # Legacy flat fields kept for backward-compat
                "home": self.x1,
                "limit": self.x2,
            },
            "brake_engaged": self.brake_engaged,
            "servo_enabled": bool(st & ST_ENABLED) if self.connected else False,
            "moving": bool(st & ST_MOVING) if self.connected else False,
            "fault": bool(st & ST_FAULT) if self.connected else False,
            "alarms": alarm_names(self.alarm_word) if self.connected else [],
            "last_result": self.last_result,
            "limit_trigger": self.limit_trigger,
            "last_home_cross": self.last_home_cross,
            "compass": self.compass.snapshot() if self.compass else {"connected": False},
            "messages": list(self._log),
        }


_controller: APUController | None = None
_controller_lock = threading.Lock()


def get_apu_controller() -> APUController:
    global _controller
    with _controller_lock:
        if _controller is None:
            _controller = APUController()
            if _controller.cfg.AUTOCONNECT:
                try:
                    _controller.connect()
                except APURefusal as exc:
                    logger.warning("[APU] autoconnect failed: %s", exc.message)
            if _controller.cfg.COMPASS_PORT:
                try:
                    _controller.compass_connect(_controller.cfg.COMPASS_PORT)
                except APURefusal as exc:
                    logger.warning("[APU] compass autoconnect failed: %s", exc.message)
        return _controller


def shutdown_apu_controller() -> None:
    if _controller is not None:
        _controller.shutdown()
