"""APU-100KG network simulator link (D:\\APU_Simulator, REST API on port 5004).

Presents the same public interface as APUController so the /apu endpoints and
the Antenna Control panel work unchanged. The simulator itself does not insist
on homing or the travel limits, so the operator rules of the real controller
(homed, ±limit, X2 end, one command at a time) are enforced here before a
command is forwarded.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import deque
from typing import Any
from urllib.parse import urlparse

import requests

from .controller import END_TOL, APURefusal

logger = logging.getLogger(__name__)

POLL_INTERVAL_S = 0.2
LOG_POLL_EVERY = 5  # fetch /api/logs every 5th status poll (~1 s)
STALE_S = 1.5
REQUEST_TIMEOUT_S = 2.0
GEAR_RATIO = 100.0
MAX_DPS = 180.0
# Simulator events that are not just echoes of our own commands
RELAYED_CATEGORIES = {"HOME", "MOVE", "LIMIT", "WARN", "STOP", "ALARM", "FAULT", "ERROR"}


def normalize_sim_url(target: str) -> str:
    target = (target or "").strip()
    if not target:
        raise APURefusal("bad_target", "Enter the simulator address as IP:port (for example 192.168.1.50:5004)")
    if not target.startswith(("http://", "https://")):
        target = f"http://{target}"
    parsed = urlparse(target)
    if not parsed.hostname:
        raise APURefusal("bad_target", f"Invalid simulator address: {target}")
    port = parsed.port or 5004
    return f"{parsed.scheme}://{parsed.hostname}:{port}"


class SimulatorController:
    mode = "simulator"

    def __init__(self, base_url: str):
        self.base_url = normalize_sim_url(base_url)
        self._http = requests.Session()
        self.connected = False
        self._sim: dict[str, Any] = {}
        self._last_ok = 0.0
        self._log: deque[dict] = deque(maxlen=50)
        self._log_seq = 0
        self._seen_events: deque[tuple] = deque(maxlen=200)
        self._alive = threading.Event()
        self._thread: threading.Thread | None = None

    # ── HTTP ─────────────────────────────────────────────────────────────────
    def _get(self, path: str) -> Any:
        r = self._http.get(f"{self.base_url}{path}", timeout=REQUEST_TIMEOUT_S)
        r.raise_for_status()
        return r.json()

    def _post(self, path: str, body: dict | None = None) -> dict:
        try:
            r = self._http.post(f"{self.base_url}{path}", json=body or {}, timeout=REQUEST_TIMEOUT_S)
            r.raise_for_status()
            data = r.json()
        except requests.RequestException as exc:
            raise APURefusal("no_comm", f"Simulator at {self.base_url} is not answering: {exc}") from exc
        if not data.get("ok", False):
            raise APURefusal("refused", f"Simulator refused: {data.get('message', 'unknown reason')}")
        self._refresh()
        return data

    def _notify(self, text: str, level: str = "info") -> None:
        self._log_seq += 1
        self._log.append({"seq": self._log_seq, "time": time.time(), "level": level, "text": text})
        logger.info("[APU-SIM] %s", text)

    # ── Background status poll ───────────────────────────────────────────────
    def _refresh(self) -> None:
        try:
            self._sim = self._get("/api/status")
            self._last_ok = time.monotonic()
        except (requests.RequestException, ValueError) as exc:
            logger.debug("simulator status failed: %s", exc)

    def _relay_events(self) -> None:
        try:
            events = self._get("/api/logs")
        except (requests.RequestException, ValueError):
            return
        for ev in reversed(events):  # simulator returns newest first
            key = (ev.get("time"), ev.get("message"))
            if key in self._seen_events:
                continue
            self._seen_events.append(key)
            if ev.get("client_ip") == "local" and ev.get("category") in RELAYED_CATEGORIES:
                level = "warning" if ev["category"] in ("LIMIT", "WARN", "STOP") else \
                    "error" if ev["category"] in ("ALARM", "FAULT", "ERROR") else "info"
                self._notify(f"[SIM] {ev.get('message')}", level)

    def _poll_loop(self) -> None:
        n = 0
        while self._alive.is_set():
            was_ok = self.comm_ok
            self._refresh()
            if was_ok and not self.comm_ok:
                self._notify(f"Simulator at {self.base_url} stopped answering", "error")
            elif not was_ok and self.comm_ok:
                self._notify("Simulator communication OK")
            if n % LOG_POLL_EVERY == 0 and self.comm_ok:
                self._relay_events()
            n += 1
            time.sleep(POLL_INTERVAL_S)

    @property
    def comm_ok(self) -> bool:
        return self.connected and time.monotonic() - self._last_ok < STALE_S

    # ── Connection ───────────────────────────────────────────────────────────
    def connect(self, *_args) -> dict:
        try:
            self._sim = self._get("/api/status")
            self._get("/api/logs")
        except (requests.RequestException, ValueError) as exc:
            raise APURefusal("no_answer", f"No APU simulator answering at {self.base_url} - check the IP, "
                                          f"port and the firewall on the simulator PC ({exc})") from exc
        # Ignore history from before this connection
        for ev in self._get("/api/logs"):
            self._seen_events.append((ev.get("time"), ev.get("message")))
        self._last_ok = time.monotonic()
        self.connected = True
        self._alive.set()
        self._thread = threading.Thread(target=self._poll_loop, name="apu-sim-poll", daemon=True)
        self._thread.start()
        self._notify(f"Connected to simulator '{self._sim.get('name', 'APU-Simulator')}' at {self.base_url}")
        return self.get_status()

    def disconnect(self) -> None:
        if self._busy:
            raise APURefusal("busy", "Busy - press STOP first")
        self.shutdown()
        self._notify("Simulator disconnected")

    def shutdown(self) -> None:
        self._alive.clear()
        self.connected = False
        self._http.close()

    # ── Operator rules (same as the hardware controller) ─────────────────────
    @property
    def _busy(self) -> bool:
        return bool(self._sim.get("busy"))

    @property
    def _limits(self) -> tuple[float, float]:
        return float(self._sim.get("angle_min", -180.0)), float(self._sim.get("angle_max", 180.0))

    def _require_ready(self, need_homed: bool = True) -> None:
        if not self.connected:
            raise APURefusal("not_connected", "APU simulator is not connected")
        if not self.comm_ok:
            raise APURefusal("no_comm", "APU simulator is not answering")
        if need_homed and not self._sim.get("homed") and self._sim.get("angle") is None:
            raise APURefusal("not_homed", "APU is not homed - press HOME first")

    def _require_idle(self) -> None:
        if self._busy:
            raise APURefusal("busy", "Busy - press STOP first")

    def _limit_block(self, cur: float, sign: int) -> str | None:
        amin, amax = self._limits
        sensors = self._sim.get("sensors") or {}
        if sign > 0 and cur >= amax - END_TOL:
            return f"Already at the + end ({amax:+.1f}°)"
        if sign < 0 and cur <= amin + END_TOL:
            return f"Already at the − end ({amin:+.1f}°)"
        if sign < 0 and sensors.get("limit"):
            return "Limit sensor X2 is ON - only moves toward + are allowed"
        return None

    @staticmethod
    def _speed(dps: float | None, default: float) -> float:
        dps = default if dps is None else float(dps)
        if dps <= 0:
            raise APURefusal("bad_speed", "Speed must be above 0")
        return min(dps, MAX_DPS)

    # ── Commands ─────────────────────────────────────────────────────────────
    def home(self, rpm: float | None = None) -> None:
        self._require_ready(need_homed=False)
        self._require_idle()
        self._post("/api/home", {"rpm": 100.0 if rpm is None else float(rpm)})

    def goto(self, target_deg: float, dps: float | None = None) -> None:
        self._require_ready()
        self._require_idle()
        amin, amax = self._limits
        target = float(target_deg)
        cur = float(self._sim.get("angle", 0.0))
        block = self._limit_block(cur, 1 if target > cur else -1 if target < cur else 0)
        if block:
            raise APURefusal("limit", block)
        if not amin - END_TOL <= target <= amax + END_TOL:
            alt = next((a for a in (target - 360.0, target + 360.0) if amin <= a <= amax), None)
            hint = f" - the same direction is {alt:+.1f}°" if alt is not None else ""
            raise APURefusal("out_of_range", f"{target:+.1f}° is beyond the APU limit "
                                             f"({amin:+.1f}° … {amax:+.1f}°){hint}",
                             {"min": amin, "max": amax, "equivalent": alt})
        self._post("/api/goto", {"angle": min(max(target, amin), amax), "dps": self._speed(dps, 18.0)})

    def move_by(self, delta_deg: float, dps: float | None = None) -> None:
        self._require_ready()
        self.goto(float(self._sim.get("angle", 0.0)) + float(delta_deg), dps)

    def jog(self, direction: int, dps: float | None = None) -> None:
        self._require_ready()
        self._require_idle()
        sign = 1 if direction > 0 else -1
        block = self._limit_block(float(self._sim.get("angle", 0.0)), sign)
        if block:
            raise APURefusal("limit", block)
        self._post("/api/jog", {"direction": sign, "dps": self._speed(dps, 3.6)})

    def stop(self) -> None:
        if not self.connected:
            raise APURefusal("not_connected", "APU simulator is not connected")
        self._post("/api/stop")
        self._notify("STOP - brake engaged", "warning")

    def brake_manual(self, engage: bool) -> None:
        self._require_ready(need_homed=False)
        if self._busy:
            raise APURefusal("busy", "Brake can only be switched while the APU is idle")
        self._post("/api/brake", {"engage": engage})
        self._notify("Brake engaged" if engage else "Brake released")

    def reset_alarm(self) -> None:
        self._require_ready(need_homed=False)
        self._require_idle()
        self._post("/api/reset_alarm")
        self._notify("Alarm reset sent")

    def compass_connect(self, *_args) -> None:
        raise APURefusal("simulated", "The simulator provides its own compass heading")

    def compass_disconnect(self) -> None:
        raise APURefusal("simulated", "The simulator provides its own compass heading")

    # ── Status (same shape as APUController.get_status) ─────────────────────
    def get_status(self) -> dict[str, Any]:
        s = self._sim
        comm_ok = self.comm_ok
        homed = bool(s.get("homed")) or (s.get("angle") is not None)
        state = s.get("state", "IDLE")
        state = state if state in ("HOMING", "MOVING") else "IDLE"
        if state == "MOVING" and s.get("target") in (s.get("angle_max"), s.get("angle_min")):
            state = "JOGGING" if s.get("busy") else state
        velocity = float(s.get("velocity", 0.0))
        if s.get("direction") == "CCW":
            velocity = -velocity
        angle = s.get("angle")
        compass = s.get("compass") or {}
        alarms = list(s.get("alarms") or [])
        amin, amax = self._limits
        return {
            "mode": self.mode,
            "connected": self.connected,
            "comm_ok": comm_ok,
            "port": self.base_url.split("://", 1)[1],
            "baudrate": None,
            "slave": None,
            "name": s.get("name"),
            "eg": None,
            "homed": homed,
            "home_source": "sensor" if homed else None,
            "state": state,
            "busy": bool(s.get("busy")),
            "angle": angle if angle is not None else (0.0 if homed else None),
            "raw_counts": None,
            "motor_rot": s.get("motor_rot"),
            "target": s.get("target") if s.get("busy") else None,
            "velocity_dps": round(velocity, 2),
            "limits": {"min": amin, "max": amax, "home_angle": float(s.get("home_angle", 180.0))},
            "speed": {
                "default_dps": 18.0,
                "jog_dps": 3.6,
                "home_rpm": 100.0,
                "max_dps": MAX_DPS,
                "rpm_per_dps": float(s.get("gear_ratio", GEAR_RATIO)) / 6.0,
            },
            "sensors": s.get("sensors") or {"home": None, "limit": None},
            "brake_engaged": s.get("brake_engaged"),
            "servo_enabled": bool(s.get("servo_enabled")),
            "moving": abs(velocity) > 0.01,
            "fault": bool(alarms),
            "alarms": alarms,
            "last_result": None,
            "limit_trigger": None,
            "last_home_cross": None,
            "compass": {
                "connected": bool(compass.get("connected")),
                "live": bool(compass.get("live")) and comm_ok,
                "port": "simulated",
                "heading": compass.get("heading"),
            },
            "messages": list(self._log),
        }
