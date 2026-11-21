

"""Manage the default APU controller, hardware connections, and per-APU instances."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import threading
from typing import Any

from .controller import APUController, APURefusal, get_apu_controller
from .modbus_rtu import parse_network_port
from .simulator import SimulatorController

logger = logging.getLogger(__name__)

Controller = APUController | SimulatorController


class APUManager:
    def __init__(self) -> None:
        self._lock = threading.RLock()

        # Default hardware controller.
        self.hardware: APUController = get_apu_controller()
        self.simulator: SimulatorController | None = None

        # Controllers mapped by APU asset UUID.
        self._controllers_by_apu: dict[str, Controller] = {}

        # Connection lifecycle state
        self._connection_state: str = "DISCONNECTED"
        self._last_connected: str | None = None
        self._last_error: str | None = None

    @property
    def active(self) -> Controller:
        with self._lock:
            return self.simulator if self.simulator is not None else self.hardware

    def get_controller_for_apu(self, apu_id: str) -> Controller:
        apu_id = str(apu_id).strip()
        if not apu_id:
            raise APURefusal("invalid_apu_id", "APU ID cannot be empty")

        with self._lock:
            controller = self._controllers_by_apu.get(apu_id)
            if controller is not None:
                return controller
            # If the hardware controller is actively connected, map to it
            if self.hardware.connected:
                self._controllers_by_apu[apu_id] = self.hardware
                return self.hardware

        raise APURefusal(
            "apu_not_connected",
            f"APU {apu_id} is not connected. Connect hardware or simulator first.",
        )

    def connect_hardware(
        self,
        port: str | None = None,
        baudrate: int | None = None,
        slave: int | None = None,
        host: str | None = None,
        apu_id: str | None = None,
    ) -> dict[str, Any]:
        """Connect physical APU hardware (serial COM port or TCP/IP device server)."""
        with self._lock:
            if self.active.get_status().get("busy"):
                raise APURefusal("busy", "APU is busy - press STOP first")

            self._connection_state = "CONNECTING"
            if self.simulator is not None:
                try:
                    self.simulator.shutdown()
                except Exception:
                    pass
                self.simulator = None

            try:
                self.hardware.connect(port=port, baudrate=baudrate, slave=slave, host=host)
                self._connection_state = "CONNECTED"
                self._last_connected = datetime.now(timezone.utc).isoformat()
                self._last_error = None

                if apu_id is not None:
                    aid = str(apu_id).strip()
                    old_ctrl = self._controllers_by_apu.pop(aid, None)
                    if old_ctrl is not None and old_ctrl is not self.hardware:
                        try:
                            old_ctrl.shutdown()
                        except Exception:
                            pass
                    self._controllers_by_apu[aid] = self.hardware

                logger.info(
                    "[APU] Physical hardware connected on %s (baudrate=%s, slave=%s, apu_id=%s)",
                    self.hardware.port,
                    self.hardware.baudrate,
                    self.hardware.slave,
                    apu_id,
                )
                return self.status(apu_id)
            except Exception as exc:
                self._connection_state = "ERROR"
                self._last_error = getattr(exc, "message", str(exc))
                logger.error("[APU] Physical hardware connection failed on %s: %s", port or host, exc)
                raise

    def connect_for_apu(
        self,
        apu_id: str,
        sim_url: str,
    ) -> dict[str, Any]:
        """Create and connect a dedicated simulator for one APU UUID."""
        apu_id = str(apu_id).strip()
        sim_url = str(sim_url).strip()

        if not apu_id:
            raise APURefusal("invalid_apu_id", "APU ID cannot be empty")
        if not sim_url:
            raise APURefusal("missing_sim_url", "Simulator URL is required")

        new_controller = SimulatorController(sim_url)
        new_controller.connect()

        with self._lock:
            old_controller = self._controllers_by_apu.get(apu_id)
            self._controllers_by_apu[apu_id] = new_controller
            self._connection_state = "CONNECTED"
            self._last_connected = datetime.now(timezone.utc).isoformat()
            self._last_error = None

        if old_controller is not None and old_controller is not self.hardware:
            try:
                old_controller.shutdown()
            except Exception:
                logger.exception("[APU] Failed to shut down previous simulator for %s", apu_id)

        logger.info("[APU] Connected simulator for apu_id=%s url=%s", apu_id, sim_url)
        return self.status(apu_id)

    def disconnect_apu(self, apu_id: str) -> dict[str, Any]:
        """Disconnect controller for a specific APU ID."""
        apu_id = str(apu_id).strip()
        with self._lock:
            controller = self._controllers_by_apu.pop(apu_id, None)

        if controller is self.hardware or (controller is None and self.hardware.connected):
            self.hardware.disconnect()
        elif controller is not None:
            controller.shutdown()

        self._connection_state = "DISCONNECTED"
        logger.info("[APU] Disconnected APU apu_id=%s", apu_id)
        return self.status(apu_id)

    def connect(
        self,
        mode: str,
        port: str | None = None,
        baudrate: int | None = None,
        slave: int | None = None,
        sim_url: str | None = None,
        host: str | None = None,
        apu_id: str | None = None,
    ) -> dict[str, Any]:
        """Connect either hardware or simulator mode."""
        mode = (mode or "hardware").strip().lower()
        if mode == "hardware":
            return self.connect_hardware(port=port, baudrate=baudrate, slave=slave, host=host, apu_id=apu_id)
        elif mode == "simulator":
            if apu_id:
                url = sim_url or self.hardware.cfg.SIM_URL
                return self.connect_for_apu(apu_id, url)
            with self._lock:
                if self.active.get_status().get("busy"):
                    raise APURefusal("busy", "Busy - press STOP first")
                url = sim_url or self.hardware.cfg.SIM_URL
                if not url:
                    raise APURefusal("missing_sim_url", "Simulator URL is required")
                new_simulator = SimulatorController(url)
                new_simulator.connect()
                old_simulator = self.simulator
                self.simulator = new_simulator
                self._connection_state = "CONNECTED"
                self._last_connected = datetime.now(timezone.utc).isoformat()
                self._last_error = None
                if old_simulator is not None:
                    old_simulator.shutdown()
                return self.status()
        else:
            raise APURefusal("invalid_mode", f"Unsupported mode: {mode}")

    def disconnect(self, apu_id: str | None = None) -> dict[str, Any]:
        """Disconnect the specified or active APU controller."""
        if apu_id is not None:
            return self.disconnect_apu(apu_id)

        with self._lock:
            if self.simulator is not None:
                self.simulator.shutdown()
                self.simulator = None
            else:
                self.hardware.disconnect()
            self._connection_state = "DISCONNECTED"
            self._controllers_by_apu.clear()

        return self.status()

    def status(self, apu_id: str | None = None) -> dict[str, Any]:
        aid = str(apu_id).strip() if apu_id is not None else None

        with self._lock:
            if aid is not None:
                controller = self._controllers_by_apu.get(aid)
                # If an explicit controller is not found, check if hardware is connected
                if controller is None and self.hardware.connected:
                    controller = self.hardware

                if controller is None:
                    # Return safe DISCONNECTED payload for this APU without throwing an error
                    conn_type = "tcp" if parse_network_port(self.hardware.port) else "serial"
                    return {
                        "apu_id": aid,
                        "mode": "hardware",
                        "status": "DISCONNECTED",
                        "connected": False,
                        "connection_type": conn_type,
                        "comm_ok": False,
                        "port": self.hardware.port,
                        "baudrate": self.hardware.baudrate,
                        "slave": self.hardware.slave,
                        "eg": self.hardware.eg,
                        "homed": False,
                        "home_source": None,
                        "state": "IDLE",
                        "busy": False,
                        "angle": None,
                        "raw_counts": None,
                        "motor_rot": None,
                        "target": None,
                        "velocity_dps": 0.0,
                        "limits": {
                            "min": self.hardware.cfg.ANGLE_MIN_DEG,
                            "max": self.hardware.cfg.ANGLE_MAX_DEG,
                            "home_angle": self.hardware.cfg.HOME_ANGLE_DEG,
                        },
                        "speed": {
                            "default_dps": self.hardware.cfg.DEFAULT_DPS,
                            "jog_dps": self.hardware.cfg.JOG_DPS,
                            "home_rpm": self.hardware.cfg.HOME_RPM,
                            "max_dps": self.hardware.max_dps,
                            "rpm_per_dps": self.hardware.cfg.GEAR_RATIO / 6.0,
                        },
                        "sensors": {
                            "x1": {"active": False, "label": "home/positive-limit", "trip_ep": None, "trip_angle": None},
                            "x2": {"active": False, "label": "negative-limit", "trip_ep": None, "trip_angle": None},
                            "home": False,
                            "limit": False,
                        },
                        "brake_engaged": None,
                        "servo_enabled": False,
                        "moving": False,
                        "fault": False,
                        "alarms": [],
                        "last_result": None,
                        "limit_trigger": None,
                        "last_home_cross": None,
                        "compass": {"connected": False},
                        "messages": [],
                        "last_connected": self._last_connected,
                        "last_error": self._last_error,
                    }
            else:
                controller = self.active

        result = controller.get_status()
        if hasattr(controller, "base_url") or (isinstance(SimulatorController, type) and isinstance(controller, SimulatorController)):
            result["mode"] = "simulator"
            result["sim_url"] = getattr(controller, "base_url", "")
            result["connection_type"] = "network"
        else:
            result.setdefault("mode", "hardware")
            result["sim_url"] = self.hardware.cfg.SIM_URL
            result["connection_type"] = "tcp" if parse_network_port(self.hardware.port) else "serial"

        result["status"] = "CONNECTED" if result.get("connected") else "DISCONNECTED"
        result["last_connected"] = self._last_connected
        result["last_error"] = self._last_error

        if aid is not None:
            result["apu_id"] = aid

        return result

    def home(self, apu_id: str, rpm: float | None = None) -> Any:
        controller = self.get_controller_for_apu(apu_id)
        logger.info("[APU] Home requested for apu_id=%s", apu_id)
        return controller.home(rpm)

    def goto(self, apu_id: str, angle: float, dps: float | None = None) -> Any:
        controller = self.get_controller_for_apu(apu_id)
        logger.info(
            "[APU] Goto requested for apu_id=%s angle=%s",
            apu_id,
            angle,
        )
        return controller.goto(angle, dps)

    def shutdown(self) -> None:
        with self._lock:
            controllers = [self.hardware]

            if self.simulator is not None:
                controllers.append(self.simulator)

            controllers.extend(self._controllers_by_apu.values())

            # Avoid shutting down the same object twice.
            unique = {id(c): c for c in controllers}
            self.simulator = None
            self._controllers_by_apu.clear()

        for controller in unique.values():
            try:
                controller.shutdown()
            except Exception:
                logger.exception("[APU] Controller shutdown failed")


_manager: APUManager | None = None
_manager_lock = threading.Lock()


def get_apu_manager() -> APUManager:
    global _manager

    with _manager_lock:
        if _manager is None:
            _manager = APUManager()
        return _manager


def shutdown_apu_manager() -> None:
    if _manager is not None:
        _manager.shutdown()
