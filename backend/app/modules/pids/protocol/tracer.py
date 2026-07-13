import os
import struct
import logging
from datetime import datetime
from typing import Any, List, Dict

from .messages import (
    ParseResult,
    CommStatusMessage,
    DeviceSummaryMessage,
    SensorTroubleMessage,
    SensorAlarmMessage,
    VersionMessage,
    DatabaseVersionMessage,
    DeviceTypeMessage,
    DiagAlarmMessage,
    DiagAlarmsMessage,
    SensorAlarmsMessage,
    SensorInUseMessage,
    ControlInUseMessage,
    SmryInUseMessage,
    DescMessage,
)
from .constants import MessageType
from .codec import NMIFrame

# Configure dedicated protocol trace logger
logger = logging.getLogger("pids.protocol")
logger.setLevel(logging.INFO)
logger.propagate = False  # Prevent propagating to root logger (terminal)

if not logger.handlers:
    logs_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../../logs"))
    os.makedirs(logs_dir, exist_ok=True)
    log_file = os.path.join(logs_dir, "sdk_protocol_trace.log")
    
    # Empty it once on startup for easy debugging/tracing
    with open(log_file, "w") as f:
        f.write("")
    
    from logging.handlers import RotatingFileHandler
    handler = RotatingFileHandler(log_file, maxBytes=10*1024*1024, backupCount=5)
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)


_packet_counter = 0

# The data-driven SDK Layout Registry
# Format: MessageType -> {
#     "repeat_size": int,  # 0 means no repeat
#     "fields": [ (Meaning, Size, StructFormat), ... ]
#     "dynamic_repeats": [ ... ]
# }
SDK_LAYOUTS = {
    MessageType.DEVC_TYPE: {
        "repeat_size": 10,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Device Type", 2, "<h"),
            ("Diag Alarms", 2, "<H"),
            ("Sensor Alarms", 2, "<H"),
            ("Control Points", 2, "<H")
        ]
    },
    MessageType.COMM_STAT: {
        "repeat_size": 4,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Connected", 1, "B"),
            ("Flags", 1, "B")
        ]
    },
    MessageType.DEVC_SMRY: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Flags", 1, "B")
        ]
    },
    MessageType.SENSOR_ALARM: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Point", 2, "<H"),
            ("Status (Alarm/Tamper)", 1, "B"),
            ("Location Count", 2, "<H")
        ],
        "dynamic_repeats": [
            {
                "offset_start": 7, 
                "count_field_offset": 5, 
                "count_field_format": "<H", 
                "repeat_size": 17, 
                "fields": [
                    ("Location Flags", 1, "B"),
                    ("Distance", 4, "<f"),
                    ("Latitude", 4, "<f"),
                    ("Longitude", 4, "<f"),
                    ("Altitude", 4, "<f")
                ]
            }
        ]
    },
    MessageType.DB_VERSION: {
        "repeat_size": 4,
        "fields": [
            ("Device Address", 2, "<H"),
            ("DB Version", 2, "<H")
        ]
    },
    MessageType.SENSOR_TRBL: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Total Points", 2, "<H")
        ],
        "dynamic_tail": {
            "offset_start": 4,
            "field": ("Compromised Points Array", "remaining", "bytes")
        }
    },
    MessageType.DIAG_ALARM: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Point", 2, "<H"),
            ("Active", 1, "B")
        ]
    },
    MessageType.CONTROL_INUSE: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Point Count", 2, "<H")
        ],
        "dynamic_tail": {
            "offset_start": 4,
            "field": ("Control Points Bitmap", "remaining", "bytes")
        }
    },
    MessageType.SENSOR_INUSE: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Point Count", 2, "<H")
        ],
        "dynamic_tail": {
            "offset_start": 4,
            "field": ("Sensor Points Capabilities (4-bit per point)", "remaining", "bytes")
        }
    },
    MessageType.SMRY_INUSE: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Summary Point Capabilities Bitmap", 1, "B")
        ]
    },
    MessageType.DESC: {
        "repeat_size": 0,
        "fields": [
            ("Device Address", 2, "<H"),
            ("Point", 2, "<H"),
            ("Type and User Flag", 1, "B")
        ],
        "dynamic_tail": {
            "offset_start": 5,
            "field": ("UTF-16LE Description String", "remaining", "bytes")
        }
    }
}

def decode_sdk_structure(frame: NMIFrame) -> list[str]:
    out = []
    layout = SDK_LAYOUTS.get(frame.msg_type)
    if not layout:
        return ["(No SDK layout defined for this message type in tracer registry)"]
        
    def _format_endian(fmt: str) -> str:
        if fmt.startswith("<"):
            return "Little"
        elif fmt.startswith(">"):
            return "Big"
        return "None"
        
    def _read_field(body: bytes, offset: int, size: Any, fmt: str) -> tuple[Any, str]:
        if size == "remaining":
            size = len(body) - offset
            if size < 0: size = 0
            raw = body[offset:offset+size]
            return raw, " ".join(f"{b:02X}" for b in raw)
            
        raw = body[offset:offset+size]
        raw_hex = " ".join(f"{b:02X}" for b in raw)
        try:
            if fmt == "bytes":
                val = raw
            else:
                val = struct.unpack_from(fmt, body, offset)[0]
        except Exception:
            val = "Decode Error"
        return val, raw_hex

    body = frame.body
    offset = 0
    repeat_size = layout.get("repeat_size", 0)
    
    def _process_fields(fields, base_offset):
        curr_offset = base_offset
        for (meaning, size, fmt) in fields:
            if curr_offset + (size if isinstance(size, int) else 0) > len(body):
                break
            val, raw_hex = _read_field(body, curr_offset, size, fmt)
            out.append(f"Offset 0x{curr_offset:02X}")
            out.append(f"{raw_hex}")
            out.append(f"{val}")
            out.append(f"{meaning}")
            out.append(f"{_format_endian(fmt)}")
            out.append("-" * 50)
            if isinstance(size, int):
                curr_offset += size
        return curr_offset

    if repeat_size > 0:
        while offset + repeat_size <= len(body):
            offset = _process_fields(layout["fields"], offset)
    else:
        offset = _process_fields(layout.get("fields", []), offset)
        
        if "dynamic_repeats" in layout:
            for d_repeat in layout["dynamic_repeats"]:
                count_off = d_repeat["count_field_offset"]
                count_fmt = d_repeat["count_field_format"]
                try:
                    count = struct.unpack_from(count_fmt, body, count_off)[0]
                except:
                    count = 0
                    
                curr_offset = d_repeat["offset_start"]
                for i in range(count):
                    out.append(f"--- Array Element {i+1} ---")
                    curr_offset = _process_fields(d_repeat["fields"], curr_offset)

        if "dynamic_tail" in layout:
            dtail = layout["dynamic_tail"]
            curr_offset = dtail["offset_start"]
            meaning, size, fmt = dtail["field"]
            if curr_offset < len(body):
                val, raw_hex = _read_field(body, curr_offset, size, fmt)
                out.append(f"Offset 0x{curr_offset:02X}")
                out.append(f"{raw_hex}")
                out.append(f"{val}")
                out.append(f"{meaning}")
                out.append(f"{_format_endian(fmt)}")
                out.append("-" * 50)

    return out

def get_expected_downstream_impact(domain_events: List[Any]) -> tuple[list[str], list[str], list[str]]:
    db_updates = set()
    ws_topics = set()
    ui_comps = set()
    
    for evt in domain_events:
        evt_name = type(evt).__name__
        if evt_name == "CommunicationStateChanged":
            db_updates.add("pids_device_summaries")
            ws_topics.add("pids.device.comm_stat")
            ui_comps.add("Dashboard")
            ui_comps.add("Device Card")
        elif evt_name == "DeviceHealthUpdated":
            db_updates.add("pids_device_summaries")
            ws_topics.add("pids.device.health")
            ui_comps.add("Dashboard")
            ui_comps.add("Device Card")
        elif evt_name == "SensorAlarmReceived":
            db_updates.add("pids_point_states")
            db_updates.add("pids_state_events (History)")
            ws_topics.add("pids.sensor.alarm")
            ui_comps.add("Live Feed")
            ui_comps.add("Timeline")
            ui_comps.add("Map")
            ui_comps.add("Dashboard")
        elif evt_name == "SensorTroubleDetected":
            db_updates.add("pids_point_states")
            ws_topics.add("pids.sensor.trouble")
            ui_comps.add("Live Feed")
            ui_comps.add("Timeline")
        elif evt_name in ("DeviceObserved", "DeviceDatabaseVersion"):
            db_updates.add("pids_devices")
            db_updates.add("pids_device_summaries")
            ws_topics.add("pids.device.registered")
            ui_comps.add("Dashboard")
        elif evt_name in ("SensorPointsDiscovered", "ControlPointsDiscovered", "SummaryPointsDiscovered"):
            db_updates.add("pids_points")
        elif evt_name == "PointDescriptionReceived":
            db_updates.add("pids_points")
            
    return list(db_updates), list(ws_topics), list(ui_comps)


def trace_packet(
    frame: NMIFrame,
    parsed_result: ParseResult,
    domain_events: List[Any],
    t_parse: float,
    t_map: float,
    t_total: float
):
    global _packet_counter
    
    msg_type_name = "UNKNOWN"
    msg = parsed_result.message
    if msg:
        msg_type_name = type(msg).__name__
        if msg_type_name.endswith("Message"):
            msg_type_name = msg_type_name[:-7]
        mapping = {
            "COMMSTATUS": "COMM_STAT",
            "DEVICESUMMARY": "DEVC_SMRY",
            "SENSORTROUBLE": "SENSOR_TRBL",
            "SENSORALARM": "SENSOR_ALARM",
            "DEVICETYPE": "DEVC_TYPE",
            "DATABASEVERSION": "DB_VERSION",
            "SENSORINUSE": "SENSOR_INUSE",
            "CONTROLINUSE": "CONTROL_INUSE",
            "SMRYINUSE": "SMRY_INUSE",
            "DESC": "DESCRIPTION",
            "NULL": "NULL",
            "LOOPBACK": "LOOPBACK"
        }
        msg_type_name = mapping.get(msg_type_name.upper(), msg_type_name.upper())
    else:
        # Fallback if parse failed
        mapping_by_type = {
            MessageType.COMM_STAT: "COMM_STAT",
            MessageType.DEVC_SMRY: "DEVC_SMRY",
            MessageType.SENSOR_TRBL: "SENSOR_TRBL",
            MessageType.SENSOR_ALARM: "SENSOR_ALARM",
            MessageType.DEVC_TYPE: "DEVC_TYPE",
            MessageType.DB_VERSION: "DB_VERSION",
            MessageType.SENSOR_INUSE: "SENSOR_INUSE",
            MessageType.CONTROL_INUSE: "CONTROL_INUSE",
            MessageType.SMRY_INUSE: "SMRY_INUSE",
            MessageType.DESC: "DESCRIPTION",
            MessageType.NULL: "NULL",
            MessageType.LOOPBACK: "LOOPBACK",
            MessageType.DIAG_ALARM: "DIAG_ALARM",
        }
        msg_type_name = mapping_by_type.get(frame.msg_type, f"0x{frame.msg_type:02X}")

    if msg_type_name in ("NULL", "LOOPBACK", "KEEPALIVE", "HEARTBEAT"):
        return
        
    _packet_counter += 1

    out = [
        "=" * 70,
        f"PACKET #{_packet_counter:06d}",
        "=" * 70,
        "",
        f"Timestamp      : {datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')[:-3]}",
        f"Opcode         : 0x{frame.msg_type:02X}",
        f"Message Type   : {msg_type_name}",
        f"Packet Length  : {frame.size} bytes",
        "",
        "Raw TCP Frame",
        "",
        "Header",
        f"{' '.join(f'{b:02X}' for b in frame.raw_frame[:5])}",
        "",
        "Body",
        f"{' '.join(f'{b:02X}' for b in frame.raw_frame[5:])}" if len(frame.raw_frame) > 5 else "(empty)",
        "",
        "-" * 70,
        "SDK Decode",
        "-" * 70,
        "Offset",
        "Raw Bytes",
        "Decoded Value",
        "Meaning",
        "Endian",
        "-" * 50
    ]
    
    out.extend(decode_sdk_structure(frame))

    out.extend([
        "",
        "-" * 70,
        "Parser Result",
        "-" * 70,
        "SUCCESS" if not parsed_result.error else "FAILED",
        "",
        "Bytes Consumed",
        f"{parsed_result.packet_length}",
        "",
        "Remaining Bytes",
        f"{len(frame.raw_frame) - parsed_result.packet_length}",
        "",
        "Warnings",
        parsed_result.error if parsed_result.error else "None",
        "",
        "-" * 70,
        "Structured Object",
        "-" * 70,
        str(msg) if msg else "None",
        "",
        "-" * 70,
        "Generated Domain Events",
        "-" * 70,
    ])
    
    if domain_events:
        for evt in domain_events:
            out.append(type(evt).__name__)
    else:
        out.append("None")
        
    out.append("")
    out.append("-" * 70)
    out.append("Expected Runtime Actions")
    out.append("-" * 70)
    out.append("NOTE: This section is derived from the Domain Events.")
    out.append("It is an expectation of downstream pipeline behaviour, NOT confirmation of execution.")
    out.append("")
    
    if domain_events:
        db_ups, ws_tops, ui_comps = get_expected_downstream_impact(domain_events)
        
        out.append("Expected EventProcessor Handlers")
        for evt in domain_events:
            evt_name = type(evt).__name__
            handler = "on_unknown()"
            if evt_name == "CommunicationStateChanged": handler = "on_communication_state_changed()"
            elif evt_name == "DeviceHealthUpdated": handler = "on_device_health_updated()"
            elif evt_name == "SensorAlarmReceived": handler = "on_sensor_alarm_received()"
            elif evt_name == "SensorTroubleDetected": handler = "on_sensor_trouble_detected()"
            elif evt_name == "DeviceObserved": handler = "on_device_observed()"
            elif evt_name == "DeviceDatabaseVersion": handler = "on_device_database_version()"
            elif evt_name == "SensorPointsDiscovered": handler = "on_sensor_points_discovered()"
            elif evt_name == "ControlPointsDiscovered": handler = "on_control_points_discovered()"
            elif evt_name == "SummaryPointsDiscovered": handler = "on_summary_points_discovered()"
            elif evt_name == "PointDescriptionReceived": handler = "on_point_description_received()"
            out.append(f"- {handler}")
        out.append("")
        
        out.append("Expected Database Updates")
        if db_ups:
            for d in sorted(db_ups): out.append(f"- {d}")
        else:
            out.append("None")
        out.append("")
        
        out.append("Expected WebSocket Topic")
        if ws_tops:
            for t in sorted(ws_tops): out.append(f"- {t}")
        else:
            out.append("None")
        out.append("")
        
        out.append("Expected UI Components")
        if ui_comps:
            for c in sorted(ui_comps): out.append(f"- {c}")
        else:
            out.append("None")
    else:
        out.append("No domain events generated.")
        
    out.append("")
    out.append("-" * 70)
    out.append("Validation")
    out.append("-" * 70)
    
    if parsed_result.error:
        out.append("Parser Error")
    elif len(frame.raw_frame) - parsed_result.packet_length != 0:
        out.append("Unexpected Remaining Bytes")
    else:
        out.append("SDK Decode Complete")
        
    out.append("======================================================================")
    out.append("\n\n\n")

    logger.info("\n".join(out))

