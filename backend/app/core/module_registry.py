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


class PredefinedAlertType(TypedDict):
    name: str
    code: str
    default_severity: str
    description: str


MODULE_ALERT_TYPES: dict[str, list[PredefinedAlertType]] = {
    "RADAR": [
        {
            "name": "New Track Detected",
            "code": "NEW_TRACK",
            "default_severity": "LOW",
            "description": "First detection of a new radar target",
        },
        {
            "name": "Track Position Update",
            "code": "TRACK_UPDATE",
            "default_severity": "LOW",
            "description": "Radar target state and position updated",
        },
        {
            "name": "Track Lost",
            "code": "LOST_TRACK",
            "default_severity": "MEDIUM",
            "description": "Radar target track lost due to inactivity",
        },
        {
            "name": "Track Anomaly",
            "code": "ANOMALY",
            "default_severity": "HIGH",
            "description": "Sudden speed jump or heading anomaly detected",
        },
        {
            "name": "Restricted Zone Target",
            "code": "CRITICAL",
            "default_severity": "CRITICAL",
            "description": "Target penetrated restricted zone perimeter",
        },
        {
            "name": "Threat Level Escalated",
            "code": "THREAT_CHANGE",
            "default_severity": "HIGH",
            "description": "Target threat classification escalated",
        },
        {
            "name": "Radar Target Alert",
            "code": "RADAR",
            "default_severity": "MEDIUM",
            "description": "General radar detection and surveillance alert",
        },
        {
            "name": "Radar Track Loss",
            "code": "RADAR_TRACK_LOSS",
            "default_severity": "HIGH",
            "description": "Target track loss notification",
        },
    ],
    "C2_NODE": [
        {
            "name": "C2 Node Offline",
            "code": "NODE_OFFLINE",
            "default_severity": "HIGH",
            "description": "Command and control node heartbeat missed or disconnected",
        },
        {
            "name": "C2 Node Degraded",
            "code": "NODE_DEGRADED",
            "default_severity": "MEDIUM",
            "description": "Command and control node degraded performance or partial link loss",
        },
        {
            "name": "C2 Node Online",
            "code": "NODE_ONLINE",
            "default_severity": "LOW",
            "description": "Command and control node restored and operational",
        },
        {
            "name": "Node Communication Fault",
            "code": "COMMUNICATION_FAULT",
            "default_severity": "HIGH",
            "description": "Subsystem data link communication failure",
        },
        {
            "name": "System Health Warning",
            "code": "SYSTEM_HEALTH_ALERT",
            "default_severity": "MEDIUM",
            "description": "Infrastructure hardware or resource threshold warning",
        },
    ],
    "DIRECTION_FINDER": [
        {
            "name": "DF Signal Detected",
            "code": "DIRECTION_FINDER",
            "default_severity": "HIGH",
            "description": "Direction finding bearing line signal detected",
        },
        {
            "name": "DF Line Intersection",
            "code": "DF_INTERSECTION",
            "default_severity": "CRITICAL",
            "description": "Multi-bearing line intersection localized emitter target",
        },
        {
            "name": "RF Emitter Triangulated",
            "code": "RF_GEOLOCATION",
            "default_severity": "HIGH",
            "description": "Multi-station RF geolocation triangulation estimate",
        },
        {
            "name": "RF Triangulation Alert",
            "code": "RF_TRIANGULATION",
            "default_severity": "HIGH",
            "description": "RF sensor triangulation event",
        },
        {
            "name": "DF Bearing Line",
            "code": "DF_BEARING",
            "default_severity": "MEDIUM",
            "description": "Single-station direction finding angle-of-arrival bearing",
        },
        {
            "name": "DF Track Established",
            "code": "DF_TRACK",
            "default_severity": "MEDIUM",
            "description": "Direction finder continuous bearing track established",
        },
    ],
    "JAMMER": [
        {
            "name": "Jammer Activity Detected",
            "code": "JAMMER",
            "default_severity": "CRITICAL",
            "description": "Electronic warfare RF jamming countermeasure activity",
        },
        {
            "name": "Jammer Active Emission",
            "code": "JAMMER_ACTIVE",
            "default_severity": "HIGH",
            "description": "Jammer transmitter actively radiating on programmed band",
        },
        {
            "name": "Jammer System Fault",
            "code": "JAMMER_FAULT",
            "default_severity": "CRITICAL",
            "description": "Jammer power amplifier or RF stage hardware fault",
        },
        {
            "name": "Jammer Thermal Warning",
            "code": "JAMMER_OVERHEAT",
            "default_severity": "HIGH",
            "description": "Jammer power stage temperature threshold exceeded",
        },
        {
            "name": "Jammer Frequency Lock Fail",
            "code": "JAMMER_FREQ_FAIL",
            "default_severity": "HIGH",
            "description": "Jammer synthesizer failed to lock on target frequency",
        },
    ],
    "ELECTRIC_FENCE": [
        {
            "name": "Electric Fence Intrusion",
            "code": "ELECTRIC_FENCE",
            "default_severity": "CRITICAL",
            "description": "High voltage perimeter fence intrusion detected",
        },
        {
            "name": "Fence Zone Intrusion",
            "code": "EF_INTRUSION",
            "default_severity": "CRITICAL",
            "description": "Perimeter fence sensor zone intrusion trigger",
        },
        {
            "name": "Fence Enclosure Tamper",
            "code": "EF_TAMPER",
            "default_severity": "HIGH",
            "description": "Electric fence energizer lid or enclosure tamper switch opened",
        },
        {
            "name": "Fence Low Voltage Warning",
            "code": "EF_VOLTAGE_LOW",
            "default_severity": "MEDIUM",
            "description": "Fence return voltage dropped below security threshold",
        },
        {
            "name": "Fence Mains Power Failure",
            "code": "EF_MAINS_FAIL",
            "default_severity": "HIGH",
            "description": "AC mains supply lost; energizer operating on battery backup",
        },
        {
            "name": "Fence Wire Cut",
            "code": "EF_CUT",
            "default_severity": "CRITICAL",
            "description": "Fence circuit continuity severed or open circuit detected",
        },
    ],
    "VEHICLE": [
        {
            "name": "Vehicle Overspeed",
            "code": "OVERSPEED",
            "default_severity": "HIGH",
            "description": "Vehicle speed exceeded defined maximum velocity threshold",
        },
        {
            "name": "Vehicle SOS Panic Alert",
            "code": "SOS",
            "default_severity": "CRITICAL",
            "description": "Vehicle operator panic / SOS emergency switch triggered",
        },
        {
            "name": "Position Jump Anomaly",
            "code": "POSITION_JUMP",
            "default_severity": "HIGH",
            "description": "Anomalous GPS position jump detected beyond physical limits",
        },
        {
            "name": "Geofence Entry",
            "code": "GEOFENCE_ENTRY",
            "default_severity": "MEDIUM",
            "description": "Vehicle entered designated boundary or operational zone",
        },
        {
            "name": "Geofence Exit",
            "code": "GEOFENCE_EXIT",
            "default_severity": "MEDIUM",
            "description": "Vehicle exited designated boundary or operational zone",
        },
        {
            "name": "Restricted Geofence Breach",
            "code": "GEOFENCE_BREACH",
            "default_severity": "CRITICAL",
            "description": "Unauthorized vehicle entry into restricted perimeter zone",
        },
        {
            "name": "Geofence Alert Zone",
            "code": "GEOFENCE_ALERT",
            "default_severity": "MEDIUM",
            "description": "Vehicle entry into monitored alert zone",
        },
    ],
    "SIGNAL_ANALYZER": [
        {
            "name": "SMS Threat Detected",
            "code": "SMS_THREAT",
            "default_severity": "HIGH",
            "description": "Suspicious or threatening SMS intercepted by cellular monitoring",
        },
        {
            "name": "Suspicious Intercept Signal",
            "code": "SIGNAL_LOG",
            "default_severity": "HIGH",
            "description": "Suspicious IMSI/IMEI or rogue cellular broadcast intercepted",
        },
        {
            "name": "Suspicious CDR Activity",
            "code": "CDR_RECORD",
            "default_severity": "MEDIUM",
            "description": "Anomalous call detail record or spoofed mobile subscriber event",
        },
        {
            "name": "High Power RF Signal",
            "code": "RF_SIGNAL",
            "default_severity": "HIGH",
            "description": "High power RF transmission detected in protected frequency band",
        },
        {
            "name": "CRFS RF Spectrum Event",
            "code": "CRFS_EVENT",
            "default_severity": "HIGH",
            "description": "CRFS spectrum monitoring receiver anomaly or threshold event",
        },
        {
            "name": "Spectrum Anomaly Detected",
            "code": "SPECTRUM_ANOMALY",
            "default_severity": "MEDIUM",
            "description": "Decodio / RF spectrum energy anomaly detected",
        },
    ],
    "VMS": [
        {
            "name": "Video Stream Error",
            "code": "VMS_STREAM_ERROR",
            "default_severity": "HIGH",
            "description": "Camera video stream RTSP / WebRTC ingestion error",
        },
        {
            "name": "VMS Recording Failure",
            "code": "VMS_RECORDING_FAIL",
            "default_severity": "HIGH",
            "description": "VMS edge / NVR recording pipeline write failure",
        },
        {
            "name": "VMS Server Connection Lost",
            "code": "VMS_CONNECTION_LOST",
            "default_severity": "CRITICAL",
            "description": "Connection to video management server lost",
        },
        {
            "name": "VMS Analytics Event",
            "code": "VMS_ANALYTICS_EVENT",
            "default_severity": "MEDIUM",
            "description": "General server-side video analytics event",
        },
        {
            "name": "VMS Virtual Tripwire",
            "code": "VMS_TRIPWIRE",
            "default_severity": "HIGH",
            "description": "Server-side video tripwire intrusion detection",
        },
    ],
    "PIDS_NODE": [
        {
            "name": "PIDS Perimeter Alarm",
            "code": "PIDS",
            "default_severity": "HIGH",
            "description": "Perimeter Intrusion Detection System alarm condition",
        },
        {
            "name": "PIDS Sensor Alarm",
            "code": "SENSOR_ALARM",
            "default_severity": "HIGH",
            "description": "PIDS sensor cable disturbance or vibration intrusion",
        },
        {
            "name": "PIDS Enclosure Tamper",
            "code": "TAMPER_ALARM",
            "default_severity": "HIGH",
            "description": "PIDS processor enclosure or sensor enclosure tamper",
        },
        {
            "name": "PIDS Diagnostic Fault",
            "code": "DIAGNOSTIC_FAULT",
            "default_severity": "MEDIUM",
            "description": "PIDS hardware diagnostic error or voltage rail deviation",
        },
        {
            "name": "PIDS Comm Failure",
            "code": "COMMUNICATION_FAIL",
            "default_severity": "CRITICAL",
            "description": "PIDS loop or network manager communication failure",
        },
        {
            "name": "PIDS Fiber Line Cut",
            "code": "FIBER_CUT",
            "default_severity": "CRITICAL",
            "description": "Fiber-optic sensor cable cut or physical break detected",
        },
    ],
    "CAMERA": [
        {
            "name": "ANPR",
            "code": "ANPR_DETECTED",
            "default_severity": "HIGH",
            "description": "Automatic number plate recognition detection",
        },
        {
            "name": "Person Fallen",
            "code": "PERSON_FALLEN",
            "default_severity": "HIGH",
            "description": "Person fallen or man-down detection",
        },
        {
            "name": "Camera Intrusion",
            "code": "INTRUSION_DETECTED",
            "default_severity": "HIGH",
            "description": "Perimeter or zone camera intrusion detection",
        },
        {
            "name": "Line Crossing",
            "code": "LINE_CROSSING",
            "default_severity": "MEDIUM",
            "description": "Virtual line crossing event",
        },
        {
            "name": "Motion Detection",
            "code": "MOTION_DETECTED",
            "default_severity": "LOW",
            "description": "Motion detected in camera field of view",
        },
        {
            "name": "FIRE_DETECTED",
            "code": "FIRE_DETECTED",
            "default_severity": "CRITICAL",
            "description": "Optical camera fire or smoke detection",
        },
        {
            "name": "CROWD_DETECTED",
            "code": "CROWD_DETECTED",
            "default_severity": "MEDIUM",
            "description": "Crowd gathering or density threshold exceeded",
        },
        {
            "name": "Camera Offline",
            "code": "CAMERA_OFFLINE",
            "default_severity": "HIGH",
            "description": "Optical camera connectivity lost or heartbeat timed out",
        },
        {
            "name": "Camera Tampering",
            "code": "CAMERA_TAMPERING",
            "default_severity": "HIGH",
            "description": "Camera lens occlusion, redirection or spray detected",
        },
    ],
    "SAND_BOX": [
        {
            "name": "Simulation Scenario Started",
            "code": "SIMULATION_START",
            "default_severity": "LOW",
            "description": "Simulation scenario execution initiated in sandbox",
        },
        {
            "name": "Simulation Scenario Stopped",
            "code": "SIMULATION_STOP",
            "default_severity": "LOW",
            "description": "Simulation scenario execution terminated in sandbox",
        },
        {
            "name": "Simulated High Threat Injected",
            "code": "SIMULATED_THREAT",
            "default_severity": "HIGH",
            "description": "High threat tactical scenario event injected",
        },
        {
            "name": "Replay Scenario Event",
            "code": "REPLAY_EVENT",
            "default_severity": "LOW",
            "description": "Historical telemetry replay event active",
        },
    ],
    "LIGHT": [
        {
            "name": "Flood Light Fault",
            "code": "LIGHT_FAULT",
            "default_severity": "HIGH",
            "description": "Smart perimeter flood light luminaire hardware fault",
        },
        {
            "name": "Flood Light Motion Detected",
            "code": "LIGHT_MOTION",
            "default_severity": "LOW",
            "description": "Motion detected by integrated flood light PIR sensor",
        },
        {
            "name": "Lighting Gateway Offline",
            "code": "GATEWAY_OFFLINE",
            "default_severity": "HIGH",
            "description": "Flood light IoT gateway controller disconnected",
        },
        {
            "name": "Light Enclosure Tamper",
            "code": "LIGHT_TAMPER",
            "default_severity": "HIGH",
            "description": "Flood light fixture or enclosure tamper switch triggered",
        },
        {
            "name": "Fence Intrusion Light Activated",
            "code": "FENCE_LIGHT_TRIGGER",
            "default_severity": "MEDIUM",
            "description": "Perimeter flood light triggered by fence zone intrusion",
        },
    ],
    "ACCESS_CONTROL": [
        {
            "name": "Access Granted",
            "code": "GRANTED",
            "default_severity": "LOW",
            "description": "Biometric or credential authentication successful",
        },
        {
            "name": "Access Denied",
            "code": "DENIED",
            "default_severity": "HIGH",
            "description": "Unauthorized access attempt; credential rejected",
        },
        {
            "name": "Door Forced Open",
            "code": "FORCED_OPEN",
            "default_severity": "CRITICAL",
            "description": "Door forced open without authorized credential release",
        },
        {
            "name": "Tailgating Detected",
            "code": "TAILGATE",
            "default_severity": "HIGH",
            "description": "Tailgating or multiple persons entering on single credential",
        },
        {
            "name": "Unregistered Face Detected",
            "code": "UNREGISTERED_FACE",
            "default_severity": "HIGH",
            "description": "Unregistered face detected at biometric terminal",
        },
        {
            "name": "Door Held Open Alarm",
            "code": "DOOR_HELD_OPEN",
            "default_severity": "MEDIUM",
            "description": "Door sensor open longer than configured duration",
        },
        {
            "name": "Access Control Event",
            "code": "ACCESS_CONTROL",
            "default_severity": "LOW",
            "description": "General access control terminal notification",
        },
    ],
}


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

