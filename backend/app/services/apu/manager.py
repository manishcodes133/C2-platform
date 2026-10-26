"""Selects which APU link the /apu endpoints drive: the real drive or a network simulator."""

from __future__ import annotations

import logging
import threading
from typing import Any

from .controller import APUController, APURefusal, get_apu_controller
from .simulator import SimulatorController

logger = logging.getLogger(__name__)


class APUManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.hardware: APUController = get_apu_controller()
        self.simulator: SimulatorController | None = None
        sim_url = self.hardware.cfg.SIM_URL
        if sim_url and self.hardware.cfg.AUTOCONNECT and not self.hardware.connected:
            try:
                self.connect("simulator", sim_url=sim_url)
            except APURefusal as exc:
                logger.warning("[APU] simulator autoconnect failed: %s", exc.message)

    @property
    def active(self) -> APUController | SimulatorController:
        return self.simulator if self.simulator is not None else self.hardware

    def connect(self, mode: str, port: str | None = None, baudrate: int | None = None,
                slave: int | None = None, sim_url: str | None = None) -> None:
        with self._lock:
            if self.active.get_status()["busy"]:
                raise APURefusal("busy", "Busy - press STOP first")
            if mode == "simulator":
                sim = SimulatorController(sim_url or self.hardware.cfg.SIM_URL)
                sim.connect()
                if self.hardware.connected:
                    self.hardware.disconnect()
                if self.simulator is not None:
                    self.simulator.shutdown()
                self.simulator = sim
            else:
                if self.simulator is not None:
                    self.simulator.disconnect()
                    self.simulator = None
                self.hardware.connect(port, baudrate, slave)

    def disconnect(self) -> None:
        with self._lock:
            if self.simulator is not None:
                self.simulator.disconnect()
                self.simulator = None
            else:
                self.hardware.disconnect()

    def status(self) -> dict[str, Any]:
        status = self.active.get_status()
        status.setdefault("mode", "hardware")
        status["sim_url"] = self.simulator.base_url if self.simulator else self.hardware.cfg.SIM_URL
        return status

    def shutdown(self) -> None:
        if self.simulator is not None:
            self.simulator.shutdown()
        self.hardware.shutdown()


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
