"""Dual-Axis APU Manager.

Provides lifecycle management and access to the DualAxisAPUController instance.
"""

from __future__ import annotations

import logging
import threading
from typing import Any

from .dual_axis_config import DualAxisAPUConfig
from .dual_axis_controller import DualAxisAPUController, DualAxisAPURefusal

logger = logging.getLogger(__name__)


class DualAxisAPUManager:
    """Manages the lifecycle, state, and coordination of the Dual-Axis APU Controller."""

    def __init__(self, cfg: DualAxisAPUConfig | None = None) -> None:
        self._lock = threading.Lock()
        self.cfg = cfg or DualAxisAPUConfig.from_env()
        self.controller = DualAxisAPUController(cfg=self.cfg)
        self.sequence_steps: list[dict[str, Any]] = []
        self.joystick_enabled = False
        self.status_text = "Ready"

        if self.cfg.AUTOCONNECT and self.cfg.AZ_PORT and self.cfg.EL_PORT:
            try:
                self.connect(self.cfg.AZ_PORT, self.cfg.EL_PORT, self.cfg.DEFAULT_BAUDRATE)
            except Exception as e:
                logger.warning("[DUAL-APU] autoconnect failed: %s", e)

    @property
    def active(self) -> DualAxisAPUController:
        return self.controller

    def connect(self, az_port: str, el_port: str, baudrate: int | None = None) -> dict[str, Any]:
        with self._lock:
            baud = baudrate or self.controller.baudrate
            self.controller.baudrate = baud
            az_ok = self.controller.set_port("az", az_port)
            el_ok = self.controller.set_port("el", el_port)
            if az_ok and el_ok:
                self.controller.remember_ports(az_port, el_port)
                self.status_text = f"Connected (Az: {az_port}, El: {el_port})"
                return {"ok": True, "az_ok": True, "el_ok": True, "status": self.status_text}
            
            self.status_text = f"Connection failed (Az: {'OK' if az_ok else 'FAILED'}, El: {'OK' if el_ok else 'FAILED'})"
            return {
                "ok": False,
                "az_ok": az_ok,
                "el_ok": el_ok,
                "error": self.status_text,
            }

    def disconnect(self) -> dict[str, Any]:
        with self._lock:
            self.controller.stop_all_motion()
            if self.controller.az_client:
                try:
                    self.controller.az_client.close()
                except Exception:
                    pass
                self.controller.az_available = False
            if self.controller.el_client:
                try:
                    self.controller.el_client.close()
                except Exception:
                    pass
                self.controller.el_available = False
            self.status_text = "Disconnected"
            return {"ok": True, "status": self.status_text}

    def status(self) -> dict[str, Any]:
        s = self.controller.get_status()
        s.update({
            "status": self.status_text,
            "joystick": self.joystick_enabled,
            "steps": self.sequence_steps,
            "configs": self.controller.get_config_list(),
        })
        return s

    def toggle_joystick(self, enabled: bool | None = None) -> bool:
        if enabled is None:
            self.joystick_enabled = not self.joystick_enabled
        else:
            self.joystick_enabled = bool(enabled)
        if not self.joystick_enabled:
            self.controller.stop_all_motion()
        self.status_text = f"Joystick {'enabled' if self.joystick_enabled else 'disabled'}"
        return self.joystick_enabled

    def shutdown(self) -> None:
        self.controller.shutdown()


def is_dual_axis_asset(asset: Any) -> bool:
    return (getattr(asset, "apu_connection_type", None) or "").upper() == "DUAL"


def asset_dual_ports(asset: Any) -> tuple[str | None, str | None, int]:
    """Return (az_port, el_port, baudrate) configured on a dual-axis APU asset.

    Serial: azimuth COM port in ``device_code``, baud rate in ``signal_source``.
    TCP: azimuth at ``ip_address:port``. Elevation is always ``apu_el_port``.
    """
    ip = getattr(asset, "ip_address", None)
    port = getattr(asset, "port", None)
    if ip:
        az = f"{ip}:{port}" if port else ip
    else:
        az = getattr(asset, "device_code", None) or None
    el = getattr(asset, "apu_el_port", None) or None
    raw_baud = str(getattr(asset, "signal_source", "") or "")
    baud = int(raw_baud) if raw_baud.isdigit() else 9600
    return az, el, baud


def connect_dual_axis_asset(asset: Any) -> dict[str, Any]:
    """Connect (or, for an inactive asset, disconnect) the dual-axis manager for an asset."""
    manager = get_dual_axis_apu_manager()
    if (getattr(asset, "status", None) or "ACTIVE").upper() != "ACTIVE":
        return manager.disconnect()
    az, el, baud = asset_dual_ports(asset)
    if not az or not el:
        return {"ok": False, "error": "Dual-axis APU asset needs both an azimuth and an elevation port."}
    return manager.connect(az, el, baud)


_dual_manager: DualAxisAPUManager | None = None
_dual_manager_lock = threading.Lock()


def get_dual_axis_apu_manager() -> DualAxisAPUManager:
    global _dual_manager
    with _dual_manager_lock:
        if _dual_manager is None:
            _dual_manager = DualAxisAPUManager()
        return _dual_manager


def shutdown_dual_axis_apu_manager() -> None:
    global _dual_manager
    with _dual_manager_lock:
        if _dual_manager is not None:
            _dual_manager.shutdown()
            _dual_manager = None
