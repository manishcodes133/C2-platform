"""HPM safety logic and per-asset registry.

An HPM is mounted on a dual-axis APU. It may only emit while:
  * it has been armed by an operator (hibernate off, enable off, unit READY),
  * its APU is tracking a DF target and is on target (the APU tracker's `on_target`),
  * the unit reports no alarm,
  * the burst has not exceeded HPM_MAX_BURST_S (default 30 s).

The poll loop (4 Hz) re-checks all of that while firing and stops emission the moment
any condition fails. The same traffic is the Modbus keep-alive: the unit is told to drop
its outputs on its own (Process Active Timeout) if C2 stops polling.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any, Callable

from .controller import HPMController, HPMError

logger = logging.getLogger(__name__)

POLL_S = 0.25
PROCESS_TIMEOUT_MS = 2000
MIN_POWER_PCT = 10
MAX_POWER_PCT = 100

SAFE, ARMED, FIRING = "SAFE", "ARMED", "FIRING"


def _max_burst_s() -> float:
    try:
        value = float(os.getenv("HPM_MAX_BURST_S", "30"))
        return value if value > 0 else 30.0
    except ValueError:
        return 30.0


class HPMRefusal(Exception):
    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


def apu_interlock(apu_id: str | None) -> tuple[bool, list[str]]:
    """Default interlock: the mounting APU is tracking a target and pointing at it."""
    if not apu_id:
        return False, ["HPM is not linked to an APU"]
    from app.services.apu.tracker_registry import get_apu_tracker

    status = get_apu_tracker(apu_id).status()
    if not status["enabled"]:
        return False, ["APU is not tracking a target"]
    if status["mode"] != "dual":
        return False, ["APU is not in dual-axis tracking mode"]
    if not status["on_target"]:
        return False, ["APU is not on target"]
    return True, []


class HPMService:
    def __init__(
        self,
        hpm_id: str,
        name: str,
        apu_id: str | None,
        controller: HPMController,
        interlock: Callable[[str | None], tuple[bool, list[str]]] = apu_interlock,
        clock: Callable[[], float] = time.monotonic,
        max_burst_s: float | None = None,
    ):
        self.hpm_id = hpm_id
        self.name = name
        self.apu_id = apu_id
        self.controller = controller
        self.interlock = interlock
        self.clock = clock
        self.max_burst_s = max_burst_s if max_burst_s is not None else _max_burst_s()

        self._lock = threading.RLock()
        self.intent = SAFE
        self.power_pct = 0
        self._fire_started: float | None = None
        self.last_event: str | None = None
        self.device: dict[str, Any] | None = None
        self.last_error: str | None = None
        self._running = False
        self._thread: threading.Thread | None = None

    # ---- lifecycle ---------------------------------------------------------
    def start(self) -> None:
        """Connect, set the unit to a known safe state and begin polling."""
        if not self.controller.connect():
            raise HPMRefusal("no_connection", self.controller.last_error or "Could not reach the HPM")
        try:
            self.controller.set_process_timeout(PROCESS_TIMEOUT_MS)
            self._write_safe()
        except HPMError as exc:
            raise HPMRefusal(exc.code, exc.message) from exc
        self._event("Connected; HPM set to SAFE")
        with self._lock:
            if self._running:
                return
            self._running = True
            self._thread = threading.Thread(target=self._loop, name=f"hpm-{self.hpm_id}", daemon=True)
            self._thread.start()

    def shutdown(self) -> None:
        """Stop emitting, make the unit safe, close the link."""
        with self._lock:
            self._running = False
        try:
            self._write_safe()
        except HPMError:
            pass
        self.controller.disconnect()
        with self._lock:
            self.intent, self.power_pct, self._fire_started = SAFE, 0, None

    # ---- device writes -----------------------------------------------------
    def _write_safe(self) -> None:
        """Enable off, reference 0, hibernate on (outputs off, no preheat)."""
        self.controller.write_reference_pct(0)
        self.controller.write_control(enable=False, hibernate=True)
        with self._lock:
            self.intent, self.power_pct, self._fire_started = SAFE, 0, None

    def _write_armed(self) -> None:
        self.controller.write_reference_pct(0)
        self.controller.write_control(enable=False, hibernate=False)

    def _event(self, text: str) -> None:
        with self._lock:
            self.last_event = text
        logger.info("[HPM %s] %s", self.name, text)

    def _wrap(self, fn: Callable[[], None]) -> None:
        try:
            fn()
        except HPMError as exc:
            raise HPMRefusal(exc.code, exc.message) from exc

    # ---- operator commands -------------------------------------------------
    def arm(self) -> None:
        self._require_connected()
        self._wrap(self._write_armed)
        with self._lock:
            self.intent, self.power_pct, self._fire_started = ARMED, 0, None
        self._event("Armed: preheating, emission still off")

    def disarm(self) -> None:
        self._require_connected()
        self._wrap(self._write_safe)
        self._event("Disarmed: HPM SAFE")

    def fire(self, power_pct: int) -> None:
        self._require_connected()
        if not MIN_POWER_PCT <= power_pct <= MAX_POWER_PCT:
            raise HPMRefusal("bad_power", f"Power must be {MIN_POWER_PCT}-{MAX_POWER_PCT} %")
        with self._lock:
            intent = self.intent
        if intent == FIRING:
            raise HPMRefusal("already_firing", "HPM is already firing")
        if intent != ARMED:
            raise HPMRefusal("not_armed", "Arm the HPM first")

        status = self._poll()
        if status["alarm"]:
            raise HPMRefusal("alarm", f"HPM alarm {status['alarm_code']} is active")
        if not status["mw_ready"] or status["state"] not in ("READY", "RUN"):
            raise HPMRefusal("not_ready", f"HPM is not ready (state {status['state']})")
        ok, reasons = self.interlock(self.apu_id)
        if not ok:
            raise HPMRefusal("interlock", "Interlock open: " + "; ".join(reasons), {"reasons": reasons})

        def go() -> None:
            self.controller.write_reference_pct(power_pct)
            self.controller.write_control(enable=True, hibernate=False)

        self._wrap(go)
        with self._lock:
            self.intent, self.power_pct, self._fire_started = FIRING, int(power_pct), self.clock()
        self._event(f"FIRING at {power_pct} %")

    def stop(self, reason: str = "Operator stop") -> None:
        """Emission off; stays armed. Never refuses for state reasons."""
        try:
            self.controller.write_reference_pct(0)
            self.controller.write_control(enable=False, hibernate=False)
        except HPMError as exc:
            # Cannot reach it: the unit drops its outputs itself (process timeout).
            with self._lock:
                self.intent, self.power_pct, self._fire_started = SAFE, 0, None
            self._event(f"Stop requested but link failed ({exc.message}); unit will time out")
            return
        with self._lock:
            if self.intent == FIRING:
                self.intent = ARMED
            self.power_pct, self._fire_started = 0, None
        self._event(f"Emission stopped: {reason}")

    def _require_connected(self) -> None:
        if not self.controller.connected:
            raise HPMRefusal("not_connected", "HPM is not connected")

    # ---- polling and safety ------------------------------------------------
    def _poll(self) -> dict[str, Any]:
        try:
            status = self.controller.read_status()
        except HPMError as exc:
            raise HPMRefusal(exc.code, exc.message) from exc
        with self._lock:
            self.device = status
        return status

    def tick(self) -> None:
        """One safety pass. Called by the poll loop; public so tests can drive it."""
        try:
            status = self._poll()
        except HPMRefusal as exc:
            with self._lock:
                self.last_error = exc.message
                was_firing = self.intent == FIRING
                if was_firing:
                    self.intent, self.power_pct, self._fire_started = SAFE, 0, None
            if was_firing:
                self._event(f"Link lost while firing ({exc.message}); unit will drop output on timeout")
            return

        with self._lock:
            self.last_error = None
            firing, started = self.intent == FIRING, self._fire_started
        if not firing:
            return

        if status["alarm"]:
            self.stop(f"HPM alarm {status['alarm_code']}")
            return
        ok, reasons = self.interlock(self.apu_id)
        if not ok:
            self.stop("Interlock lost: " + "; ".join(reasons))
            return
        if started is not None and self.clock() - started >= self.max_burst_s:
            self.stop(f"Burst limit {self.max_burst_s:g} s reached")

    def _loop(self) -> None:
        while True:
            with self._lock:
                if not self._running:
                    return
            try:
                self.tick()
            except Exception:
                logger.exception("[HPM %s] poll failed", self.name)
            time.sleep(POLL_S)

    # ---- status ------------------------------------------------------------
    def status(self) -> dict[str, Any]:
        ok, reasons = self.interlock(self.apu_id)
        with self._lock:
            firing_s = (
                round(self.clock() - self._fire_started, 1) if self._fire_started is not None else None
            )
            return {
                "hpm_id": self.hpm_id,
                "name": self.name,
                "apu_id": self.apu_id,
                "connected": self.controller.connected,
                "intent": self.intent,
                "power_pct": self.power_pct,
                "firing_s": firing_s,
                "max_burst_s": self.max_burst_s,
                "interlock": {"ok": ok, "reasons": reasons},
                "device": self.device,
                "last_event": self.last_event,
                "last_error": self.last_error or self.controller.last_error,
            }


# ---- registry -------------------------------------------------------------
_services: dict[str, HPMService] = {}
_registry_lock = threading.Lock()


def get_hpm_service(hpm_id: str) -> HPMService | None:
    with _registry_lock:
        return _services.get(str(hpm_id))


def register_hpm_service(service: HPMService) -> HPMService:
    """Install a service, shutting down any previous one for the same HPM."""
    with _registry_lock:
        old = _services.get(service.hpm_id)
        _services[service.hpm_id] = service
    if old is not None:
        old.shutdown()
    return service


def remove_hpm_service(hpm_id: str) -> None:
    with _registry_lock:
        service = _services.pop(str(hpm_id), None)
    if service is not None:
        service.shutdown()


def shutdown_all_hpm() -> None:
    """Make every HPM safe (used on backend shutdown)."""
    with _registry_lock:
        services = list(_services.values())
        _services.clear()
    for service in services:
        try:
            service.shutdown()
        except Exception:
            logger.exception("[HPM %s] shutdown failed", service.name)
