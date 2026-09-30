"""
Canonical Module Registry
=========================
Defines the canonical C2 Platform modules.

Modules:
- Radar (RADAR)
- C2 Node (C2_NODE)
- Direction Finder (DIRECTION_FINDER)
- Jammer (JAMMER)
- Electric Fence (ELECTRIC_FENCE)
- Vehicle (VEHICLE)
- Signal Analyzer (SIGNAL_ANALYZER)
- VMS (VMS)
- PIDS Node (PIDS_NODE)
- Camera (CAMERA)
- Sand Box (SAND_BOX)
- Light (LIGHT)
- Access Control (ACCESS_CONTROL)
"""

from typing import TypedDict


class ModuleMetadata(TypedDict):
    id: str
    code: str
    name: str
    description: str
    category: str


CANONICAL_MODULES: list[ModuleMetadata] = [
    {
        "id": "RADAR",
        "code": "RADAR",
        "name": "Radar",
        "description": "Radar target acquisition, tracking and sector surveillance",
        "category": "Surveillance",
    },
    {
        "id": "C2_NODE",
        "code": "C2_NODE",
        "name": "C2 Node",
        "description": "Command and control node infrastructure and health",
        "category": "Infrastructure",
    },
    {
        "id": "DIRECTION_FINDER",
        "code": "DIRECTION_FINDER",
        "name": "Direction Finder",
        "description": "RF direction finding, bearing lines and intersection telemetry",
        "category": "RF / Electronic",
    },
    {
        "id": "JAMMER",
        "code": "JAMMER",
        "name": "Jammer",
        "description": "Electronic warfare RF jamming and countermeasure controls",
        "category": "Countermeasure",
    },
    {
        "id": "ELECTRIC_FENCE",
        "code": "ELECTRIC_FENCE",
        "name": "Electric Fence",
        "description": "Perimeter electric fence energizer voltage, intrusion and tamper monitoring",
        "category": "Perimeter",
    },
    {
        "id": "VEHICLE",
        "code": "VEHICLE",
        "name": "Vehicle",
        "description": "Mobile asset tracking, speed and telematics telemetry",
        "category": "Mobile Asset",
    },
    {
        "id": "SIGNAL_ANALYZER",
        "code": "SIGNAL_ANALYZER",
        "name": "Signal Analyzer",
        "description": "Decodio spectrum analysis and signal detection monitoring",
        "category": "RF / Electronic",
    },
    {
        "id": "VMS",
        "code": "VMS",
        "name": "VMS",
        "description": "Video Management System (Milestone, i2V) camera analytics and events",
        "category": "Surveillance",
    },
    {
        "id": "PIDS_NODE",
        "code": "PIDS_NODE",
        "name": "PIDS Node",
        "description": "Perimeter Intrusion Detection System (Senstar Network Manager)",
        "category": "Perimeter",
    },
    {
        "id": "CAMERA",
        "code": "CAMERA",
        "name": "Camera",
        "description": "Optical and PTZ surveillance camera telemetry and feeds",
        "category": "Surveillance",
    },
    {
        "id": "SAND_BOX",
        "code": "SAND_BOX",
        "name": "Sand Box",
        "description": "Simulation, replay and sandboxed experimentation environment",
        "category": "Simulation",
    },
    {
        "id": "LIGHT",
        "code": "LIGHT",
        "name": "Light",
        "description": "Smart perimeter and area flood light controls and status",
        "category": "Perimeter",
    },
    {
        "id": "ACCESS_CONTROL",
        "code": "ACCESS_CONTROL",
        "name": "Access Control",
        "description": "FaceChk AMS biometric access doors, zones and credential validation",
        "category": "Access",
    },
]

MODULE_MAP: dict[str, ModuleMetadata] = {
    m["id"]: m for m in CANONICAL_MODULES
}

VALID_MODULE_IDS: set[str] = set(MODULE_MAP.keys())


def normalize_module_id(value: str | None) -> str | None:
    """
    Normalize module identifiers from various casings/aliases to the canonical module ID.
    Examples:
      'df' -> 'DIRECTION_FINDER'
      'directionfinder' -> 'DIRECTION_FINDER'
      'c2' -> 'C2_NODE'
      'pids' -> 'PIDS_NODE'
      'sandbox' -> 'SAND_BOX'
      'accesscontrol' -> 'ACCESS_CONTROL'
      'electricfence' -> 'ELECTRIC_FENCE'
    """
    if not value:
        return None

    normalized = str(value).strip().upper().replace("-", "_").replace(" ", "_")
    condensed = normalized.replace("_", "")

    alias_map = {
        "DF": "DIRECTION_FINDER",
        "DIRECTIONFINDER": "DIRECTION_FINDER",
        "C2": "C2_NODE",
        "C2NODE": "C2_NODE",
        "JAMMER": "JAMMER",
        "RADAR": "RADAR",
        "ENERGIZER": "ELECTRIC_FENCE",
        "ENERZIZER": "ELECTRIC_FENCE",
        "ELECTRICFENCE": "ELECTRIC_FENCE",
        "VMS": "VMS",
        "PIDS": "PIDS_NODE",
        "PIDSNODE": "PIDS_NODE",
        "CAMERA": "CAMERA",
        "SANDBOX": "SAND_BOX",
        "LIGHT": "LIGHT",
        "FLOODLIGHT": "LIGHT",
        "ACCESSCONTROL": "ACCESS_CONTROL",
        "SIGNALANALYZER": "SIGNAL_ANALYZER",
    }

    if condensed in alias_map:
        return alias_map[condensed]

    if normalized.startswith("VEHICLE"):
        return "VEHICLE"

    if normalized in VALID_MODULE_IDS:
        return normalized

    return normalized


def is_valid_module(module_id: str | None) -> bool:
    """Check if the provided module identifier is a valid canonical module."""
    normalized = normalize_module_id(module_id)
    return normalized in VALID_MODULE_IDS
