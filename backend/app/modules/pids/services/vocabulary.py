"""
Alarm classification helpers.

Maps a raw sensor/diagnostic point on a device to a human-friendly alarm
type and severity. The mapping is driven by the point catalog in the
Senstar spec (Silver / FiberPatrol / Sennet / Sentrax point tables); values
outside the catalog fall back to a generic "Sensor point N" label with
MAJOR severity so the operator always sees an actionable row.
"""

from __future__ import annotations

from typing import Final

from ..models.alarm import (
    SEVERITY_CRITICAL,
    SEVERITY_INFORMATION,
    SEVERITY_MAJOR,
    SEVERITY_MINOR,
    SEVERITY_WARNING,
)

# Explicit classification tables for diagnostic alarms
_DIAG_SEVERITY: dict[str, dict[int, str]] = {
    "silver": {
        1: SEVERITY_MAJOR,     # Enclosure Tamper (E) -> Tamper is MAJOR
        2: SEVERITY_CRITICAL,  # Program Flash Error (C)
        3: SEVERITY_CRITICAL,  # RAM Error (C)
        4: SEVERITY_CRITICAL,  # Processor Boot Fail (C)
        5: SEVERITY_CRITICAL,  # 8V Rail Fault (C)
        6: SEVERITY_CRITICAL,  # 3V Rail Fault (C)
        7: SEVERITY_CRITICAL,  # 1V8 Rail Fault (C)
        8: SEVERITY_CRITICAL,  # 1V2 Rail Fault (C)
        9: SEVERITY_WARNING,   # Input Power Fail (W)
        10: SEVERITY_WARNING,  # Side A Power Fault (W)
        11: SEVERITY_WARNING,  # Side B Power Fault (W)
        12: SEVERITY_WARNING,  # Side A Supervision (W)
        13: SEVERITY_WARNING,  # Side B Supervision (W)
        14: SEVERITY_WARNING,  # Side A Interference (W)
        15: SEVERITY_WARNING,  # Side B Interference (W)
        16: SEVERITY_CRITICAL, # Processor Offline (C)
    },
    "fiberpatrol": {
        1: SEVERITY_WARNING,   # Processor Fault (W)
        2: SEVERITY_WARNING,   # COM Fault (W)
        3: SEVERITY_WARNING,   # Transmitter Fault (W)
        4: SEVERITY_WARNING,   # Receiver Fault (W)
        5: SEVERITY_CRITICAL,  # ADC Fault (C)
        6: SEVERITY_WARNING,   # Environmental Fault (W)
        7: SEVERITY_CRITICAL,  # Sensor 1 Fault (C)
        8: SEVERITY_CRITICAL,  # Sensor 2 Fault (C)
        9: SEVERITY_CRITICAL,  # Optical Power Fault (C)
        10: SEVERITY_WARNING,  # Fiber cut (W)
    },
    "sennet": {
        1: SEVERITY_CRITICAL,  # ROM Error (C)
        2: SEVERITY_CRITICAL,  # RAM Error (C)
        3: SEVERITY_MAJOR,     # Enclosure Tamper (E)
        4: SEVERITY_WARNING,   # AC Power Fail (W)
    },
    "sentrax": {
        1: SEVERITY_CRITICAL,  # RAM Error (C)
        2: SEVERITY_CRITICAL,  # ROM Error (C)
        3: SEVERITY_MAJOR,     # Enclosure Tamper (E)
        4: SEVERITY_WARNING,   # TM Power OFF (W)
        5: SEVERITY_CRITICAL,  # CM Offline (C)
    }
}

def default_severity(category: str) -> str:
    """Return the default severity for a category."""
    if category.upper() == "COMMUNICATION":
        return SEVERITY_CRITICAL
    if category.upper() == "TAMPER":
        return SEVERITY_MAJOR
    if category.upper() == "DIAGNOSTIC":
        return SEVERITY_WARNING
    return SEVERITY_MAJOR

def classify_diagnostic(family: str, point: int) -> str:
    """Explicit severity classification for a diagnostic point based on the protocol."""
    return _DIAG_SEVERITY.get(family, {}).get(point, SEVERITY_WARNING)

def classify_sensor(is_tamper: bool) -> str:
    """Explicit severity classification for a sensor point."""
    if is_tamper:
        return SEVERITY_MAJOR
    return SEVERITY_MAJOR
