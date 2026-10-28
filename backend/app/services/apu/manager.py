# """Selects which APU link the /apu endpoints drive: the real drive or a network simulator."""

# from __future__ import annotations

# import logging
# import threading
# from typing import Any

# from .controller import APUController, APURefusal, get_apu_controller
# from .simulator import SimulatorController

# logger = logging.getLogger(__name__)


# class APUManager:
#     def __init__(self) -> None:
#         self._lock = threading.Lock()
#         self.hardware: APUController = get_apu_controller()
#         self.simulator: SimulatorController | None = None
#         sim_url = self.hardware.cfg.SIM_URL
#         if sim_url and self.hardware.cfg.AUTOCONNECT and not self.hardware.connected:
#             try:
#                 self.connect("simulator", sim_url=sim_url)
#             except APURefusal as exc:
#                 logger.warning("[APU] simulator autoconnect failed: %s", exc.message)

#     @property
#     def active(self) -> APUController | SimulatorController:
#         return self.simulator if self.simulator is not None else self.hardware

#     def connect(self, mode: str, port: str | None = None, baudrate: int | None = None,
#                 slave: int | None = None, sim_url: str | None = None) -> None:
#         with self._lock:
#             if self.active.get_status()["busy"]:
#                 raise APURefusal("busy", "Busy - press STOP first")
#             if mode == "simulator":
#                 sim = SimulatorController(sim_url or self.hardware.cfg.SIM_URL)
#                 sim.connect()
#                 if self.hardware.connected:
#                     self.hardware.disconnect()
#                 if self.simulator is not None:
#                     self.simulator.shutdown()
#                 self.simulator = sim
#             else:
#                 if self.simulator is not None:
#                     self.simulator.disconnect()
#                     self.simulator = None
#                 self.hardware.connect(port, baudrate, slave)

#     def disconnect(self) -> None:
#         with self._lock:
#             if self.simulator is not None:
#                 self.simulator.disconnect()
#                 self.simulator = None
#             else:
#                 self.hardware.disconnect()

#     # def status(self, apu_id: str | None = None) -> dict[str, Any]:
#     #     status = self.active.get_status()
#     #     status.setdefault("mode", "hardware")
#     #     status["sim_url"] = (
#     #         self.simulator.base_url
#     #         if self.simulator
#     #         else self.hardware.cfg.SIM_URL
#     #     )

#     #     if apu_id is not None:
#     #         status["apu_id"] = apu_id

#     #     return status

#     def status(self, apu_id: str | None = None) -> dict[str, Any]:
#         controller = self.active
#         status = controller.get_status()

#         status.setdefault(
#             "mode",
#             "simulator" if self.simulator is not None else "hardware",
#         )

#         status["sim_url"] = (
#             self.simulator.base_url
#             if self.simulator is not None
#             else self.hardware.cfg.SIM_URL
#         )

#         if apu_id is not None:
#             status["apu_id"] = apu_id

#         return status

#     def home(self, apu_id: str, rpm: float) -> Any:
#         logger.info("[APU] Home command requested for APU %s", apu_id)

#         controller = self.active

#         return controller.home(rpm)

#     def shutdown(self) -> None:
#         if self.simulator is not None:
#             self.simulator.shutdown()
#         self.hardware.shutdown()


# _manager: APUManager | None = None
# _manager_lock = threading.Lock()


# def get_apu_manager() -> APUManager:
#     global _manager
#     with _manager_lock:
#         if _manager is None:
#             _manager = APUManager()
#         return _manager


# def shutdown_apu_manager() -> None:
#     if _manager is not None:
#         _manager.shutdown()




"""Manage the default APU controller and per-APU simulator instances."""

from __future__ import annotations

import logging
import threading
from typing import Any

from .controller import APUController, APURefusal, get_apu_controller
from .simulator import SimulatorController

logger = logging.getLogger(__name__)

Controller = APUController | SimulatorController


class APUManager:
    def __init__(self) -> None:
        self._lock = threading.RLock()

        # Legacy/default controller.
        self.hardware: APUController = get_apu_controller()
        self.simulator: SimulatorController | None = None

        # Independent simulator instance for each APU asset UUID.
        self._controllers_by_apu: dict[str, SimulatorController] = {}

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

        if controller is None:
            raise APURefusal(
                "apu_not_configured",
                f"No simulator is registered for APU {apu_id}",
            )

        return controller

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

        # Connect before replacing any existing controller.
        new_controller.connect()

        with self._lock:
            old_controller = self._controllers_by_apu.get(apu_id)
            self._controllers_by_apu[apu_id] = new_controller

        if old_controller is not None:
            try:
                old_controller.shutdown()
            except Exception:
                logger.exception(
                    "[APU] Failed to shut down previous simulator for %s",
                    apu_id,
                )

        logger.info(
            "[APU] Connected simulator for apu_id=%s url=%s",
            apu_id,
            sim_url,
        )

        return self.status(apu_id)

    def disconnect_apu(self, apu_id: str) -> None:
        apu_id = str(apu_id).strip()

        with self._lock:
            controller = self._controllers_by_apu.pop(apu_id, None)

        if controller is None:
            raise APURefusal(
                "apu_not_configured",
                f"No simulator is registered for APU {apu_id}",
            )

        controller.shutdown()
        logger.info("[APU] Disconnected simulator for apu_id=%s", apu_id)

    def connect(
        self,
        mode: str,
        port: str | None = None,
        baudrate: int | None = None,
        slave: int | None = None,
        sim_url: str | None = None,
    ) -> None:
        """Connect the legacy/default controller."""
        with self._lock:
            if self.active.get_status().get("busy"):
                raise APURefusal("busy", "Busy - press STOP first")

            if mode == "simulator":
                url = sim_url or self.hardware.cfg.SIM_URL

                if not url:
                    raise APURefusal(
                        "missing_sim_url",
                        "Simulator URL is required",
                    )

                new_simulator = SimulatorController(url)
                new_simulator.connect()

                old_simulator = self.simulator
                self.simulator = new_simulator

                if old_simulator is not None:
                    old_simulator.shutdown()

            elif mode == "hardware":
                if self.simulator is not None:
                    self.simulator.shutdown()
                    self.simulator = None

                self.hardware.connect(port, baudrate, slave)

            else:
                raise APURefusal("invalid_mode", f"Unsupported mode: {mode}")

    def disconnect(self) -> None:
        with self._lock:
            if self.simulator is not None:
                self.simulator.shutdown()
                self.simulator = None
            else:
                self.hardware.disconnect()

    def status(self, apu_id: str | None = None) -> dict[str, Any]:
        controller = (
            self.get_controller_for_apu(apu_id)
            if apu_id is not None
            else self.active
        )

        result = controller.get_status()

        if isinstance(controller, SimulatorController):
            result["mode"] = "simulator"
            result["sim_url"] = controller.base_url
        else:
            result.setdefault("mode", "hardware")
            result["sim_url"] = self.hardware.cfg.SIM_URL

        if apu_id is not None:
            result["apu_id"] = str(apu_id).strip()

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
