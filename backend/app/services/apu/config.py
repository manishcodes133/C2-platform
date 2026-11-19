"""APU-100KG settings (equivalent of apu_config.py in the vendor project).

Every value can be overridden with an environment variable of the same name
prefixed with ``APU_`` (for example ``APU_PORT=COM4``).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, fields


def _env(name: str, default):
    raw = os.getenv(f"APU_{name}")
    if raw is None or raw == "":
        return default
    if isinstance(default, bool):
        return raw.strip().lower() in {"1", "true", "yes", "on"}
    return type(default)(raw)


@dataclass
class APUConfig:
    # Drive link
    PORT: str = "COM11"
    BAUDRATE: int = 9600
    SLAVE_ID: int = 32
    AUTOCONNECT: bool = False
    WORD_ORDER_HIGH_FIRST: bool = True

    # Mechanics
    GEAR_RATIO: float = 100.0
    DEFAULT_EG: int = 10000
    HOME_ANGLE_DEG: float = 180.0   # angle registered at X1 (positive / home end)
    ANGLE_MIN_DEG: float = -180.0
    ANGLE_MAX_DEG: float = 180.0
    INVERT_DIRECTION: bool = False

    # Sensor active-level (0 = active-low / NPN, 1 = active-high / PNP) — set per sensor
    X1_ACTIVE_BIT_VALUE: int = 0    # X1: home / positive-limit end sensor
    X2_ACTIVE_BIT_VALUE: int = 0    # X2: negative-limit end sensor (physically installed)

    # X2 negative-limit reference angle (angle at which X2 trips on the negative end)
    X2_ANGLE_DEG: float = -180.0

    # Speeds (APU degrees per second)
    DEFAULT_DPS: float = 18.0
    JOG_DPS: float = 3.6
    HOME_RPM: float = 100.0
    MAX_RPM: float = 3000.0
    TRIM_RPM: float = 10.0
    SUDDEN_ACCEL: int = 30000

    # Accuracy / safety
    POSITION_TOLERANCE_MOTOR_DEG: float = 0.2
    BRAKE_RELEASE_DELAY: float = 0.05
    HOME_MAX_TRAVEL_DEG: float = 400.0
    HOME_DRIFT_WARN_DEG: float = 2.0
    LIMIT_STOPS_MOTION: bool = True
    LIMIT_ARRIVAL_TOL_DEG: float = 3.0
    SERVO_OFF_ON_IDLE: bool = False
    SENSOR_POLL_SLEEP: float = 0.002

    # Network simulator (D:\APU_Simulator), e.g. "192.168.1.50:5004"
    SIM_URL: str = ""

    # Compass link (optional, must be a different port from the drive)
    COMPASS_PORT: str = ""
    COMPASS_BAUD: int = 9600
    COMPASS_ADDR: int = 0

    @classmethod
    def from_env(cls) -> "APUConfig":
        defaults = cls()
        return cls(**{f.name: _env(f.name, getattr(defaults, f.name)) for f in fields(cls)})
