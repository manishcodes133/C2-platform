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

# ── Severity vocabulary (matches the frontend theme's ops colours) ────────────
SEVERITY_CRITICAL: Final[str] = "CRITICAL"
SEVERITY_MAJOR: Final[str] = "MAJOR"
SEVERITY_MINOR: Final[str] = "MINOR"
SEVERITY_WARNING: Final[str] = "WARNING"
SEVERITY_INFORMATION: Final[str] = "INFORMATION"


# Category → severity used when the concrete point label is unknown.
_CATEGORY_DEFAULT_SEVERITY = {
    "SENSOR":        SEVERITY_MAJOR,
    "TAMPER":        SEVERITY_CRITICAL,
    "DIAGNOSTIC":    SEVERITY_WARNING,
    "COMMUNICATION": SEVERITY_CRITICAL,
}


# Points that always signal a critical event regardless of device family.
_CRITICAL_DIAG_KEYWORDS = (
    "Fiber Cut",
    "Enclosure Tamper",
    "Enclosure tamper",
    "Input Power",
    "Input power",
    "Program Flash",
    "Program flash",
    "Processor Fault",
    "Processor boot",
    "Battery",
    "Detector Current",
    "Detector Amplifier",
)

# Sensor points that carry heightened severity (interference / jamming).
_CRITICAL_SENSOR_KEYWORDS = (
    "interference",
    "jam",
    "Fiber",
    "spoof",
)


def default_severity(category: str) -> str:
    """Return the default severity for a category."""
    return _CATEGORY_DEFAULT_SEVERITY.get(category.upper(), SEVERITY_MAJOR)


def classify_diagnostic(label: str) -> str:
    """Severity for a diagnostic-point label."""
    if any(k in label for k in _CRITICAL_DIAG_KEYWORDS):
        return SEVERITY_CRITICAL
    return SEVERITY_WARNING


def classify_sensor(label: str, is_tamper: bool) -> str:
    """Severity for a sensor-point label."""
    if is_tamper:
        return SEVERITY_CRITICAL
    if any(k.lower() in label.lower() for k in _CRITICAL_SENSOR_KEYWORDS):
        return SEVERITY_CRITICAL
    return SEVERITY_MAJOR
