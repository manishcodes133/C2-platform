"""Dual-Axis APU settings and tunables.

Allows configuring azimuth and elevation physical limits, speeds, calibrations,
timing and hardware sensor polarity. All values can be overridden with
environment variables prefixed with ``DUAL_APU_`` (e.g. ``DUAL_APU_AZ_MAX_RPM=1000``).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, fields


def _env(name: str, default):
    raw = os.getenv(f"DUAL_APU_{name}")
    if raw is None or raw == "":
        return default
    if isinstance(default, bool):
        return raw.strip().lower() in {"1", "true", "yes", "on"}
    return type(default)(raw)


@dataclass
class DualAxisAPUConfig:
    # ── Drive link / Connection ─────────────────────────────────────────────
    DEFAULT_BAUDRATE: int = 9600
    AZ_PORT: str = ""
    EL_PORT: str = ""
    AUTOCONNECT: bool = False

    # ── Angle ranges ────────────────────────────────────────────────────────
    # Elevation: 0 = centre (home), -90 reverse ... +90 forward
    EL_MIN_ANGLE: float = -90.0
    EL_MAX_ANGLE: float = 90.0

    # Azimuth: X2 (forward end) = home = +170, X1 (reverse end) = -170
    AZ_MAX_ANGLE: float = 170.0
    AZ_MIN_ANGLE: float = -170.0
    AZ_HOME_ANGLE: float = 170.0

    POSITION_TOLERANCE: float = 0.05
    TABLE_EDGE_TOLERANCE: float = 0.01

    # ── Speed settings (RPM) ────────────────────────────────────────────────
    AZ_MAX_RPM: int = 1000
    EL_MAX_RPM: int = 300
    DEFAULT_AZ_SPEED: int = 500
    DEFAULT_EL_SPEED: int = 200

    PRE_HOME_MANUAL_RPM: int = 500
    AZ_HOMING_RPM: int = 500

    # ── Table mode settings ─────────────────────────────────────────────────
    TABLE_AZ_RPM: int = 1500
    TABLE_EL_RPM: int = 500
    TABLE_AZ_MAX_RPM: int = 1500
    TABLE_EL_MAX_RPM: int = 500

    # Table calibration:
    # Azimuth:  500 RPM -> 340 deg in 170 s
    # Elevation: 300 RPM -> 180 deg in 44 s
    TABLE_AZ_CAL_RPM: float = 500.0
    TABLE_AZ_CAL_DEG: float = 340.0
    TABLE_AZ_CAL_SECONDS: float = 170.0
    TABLE_EL_CAL_RPM: float = 300.0
    TABLE_EL_CAL_DEG: float = 180.0
    TABLE_EL_CAL_SECONDS: float = 44.0

    # ── Standard calibration ────────────────────────────────────────────────
    # Azimuth:   500 RPM -> 10 deg in 3.5 s
    # Elevation: 200 RPM -> 10 deg in 3.5 s
    AZ_REF_RPM: float = 500.0
    AZ_REF_DEG: float = 10.0
    AZ_REF_SECONDS: float = 3.5
    EL_REF_RPM: float = 200.0
    EL_REF_DEG: float = 10.0
    EL_REF_SECONDS: float = 3.5

    # ── Digital inputs / Limit switches polarity ────────────────────────────
    # True -> NC wiring (bit is 0 when switch triggered)
    # False -> NO wiring (bit is 1 when switch triggered)
    # Azimuth X2 is active high (NO) on this hardware.
    AZ_X1_ACTIVE_LOW: bool = True
    AZ_X2_ACTIVE_LOW: bool = False
    AZ_X3_ACTIVE_LOW: bool = True
    AZ_X4_ACTIVE_LOW: bool = True

    EL_X1_ACTIVE_LOW: bool = True
    EL_X2_ACTIVE_LOW: bool = True
    EL_X3_ACTIVE_LOW: bool = True
    EL_X4_ACTIVE_LOW: bool = True

    AZ_IGNORE_AUX_INPUTS: bool = False
    EL_IGNORE_AUX_INPUTS: bool = False

    # ── Delays and timeouts ─────────────────────────────────────────────────
    BRAKE_RELEASE_WAIT: float = 0.2
    BRAKE_ENGAGE_WAIT: float = 0.2
    SERVO_BRAKE_CONTROL_ENABLED: bool = True
    LIMIT_POLL_INTERVAL: float = 0.05
    AUTO_DETECT_TIMEOUT: float = 0.6

    # ── Simulator default ports ─────────────────────────────────────────────
    SIM_DEFAULT_AZ_PORT: int = 5020
    SIM_DEFAULT_EL_PORT: int = 5021
    SIM_DEFAULT_WEB_PORT: int = 8080

    # ── Persistence files ───────────────────────────────────────────────────
    CONFIG_FILE: str = "dual_apu_configs.json"
    PORT_MEMORY_FILE: str = "dual_apu_port_memory.json"

    @classmethod
    def from_env(cls) -> "DualAxisAPUConfig":
        defaults = cls()
        return cls(**{f.name: _env(f.name, getattr(defaults, f.name)) for f in fields(cls)})
