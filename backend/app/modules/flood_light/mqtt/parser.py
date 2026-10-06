"""
MQTT message parser for the Flood Light module.

Handles:
  1. Compact telemetry field mapping (p→power, b→brightness_pct, etc.)
  2. Gateway status message parsing
  3. Command acknowledgement (ACK) parsing
  4. Group state parsing

All parsing is defensive — invalid or unexpected fields are logged and ignored,
never raised to callers, to prevent MQTT message processing failures from
disrupting the subscriber loop.

Compact field map (from DYNASAS Fencing_Light_MQTT_API spec):
  id    → light_id
  p     → power          (bool)
  b     → brightness_pct (int 0-100)
  m     → mode           (int or str, e.g. "auto")
  f     → fencing sub-object:
    f.en  → fencing_enabled        (bool)
    f.tr  → fencing_triggered      (bool)
    f.td  → fencing_trigger_duration_s (int)
  s     → sensor sub-object:
    s.mot → motion_detected (bool)
    s.occ → occupancy       (bool)
    s.age → motion_age_s    (int)
  flt   → fault           (bool)
  ts    → telemetry_ts_ms (int, Unix ms epoch)
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Union

logger = logging.getLogger(__name__)


# ── Parsed data containers ────────────────────────────────────────────────────

class ParsedLightState:
    """Parsed individual light telemetry."""

    __slots__ = (
        "light_id",
        "power",
        "brightness_pct",
        "mode",
        "fencing_enabled",
        "fencing_triggered",
        "fencing_trigger_duration_s",
        "motion_detected",
        "occupancy",
        "motion_age_s",
        "fault",
        "telemetry_at",
        "raw",
    )

    def __init__(self) -> None:
        self.light_id: Optional[str] = None
        self.power: Optional[bool] = None
        self.brightness_pct: Optional[int] = None
        self.mode: Optional[Union[int, str]] = None
        self.fencing_enabled: Optional[bool] = None
        self.fencing_triggered: Optional[bool] = None
        self.fencing_trigger_duration_s: Optional[int] = None
        self.motion_detected: Optional[bool] = None
        self.occupancy: Optional[bool] = None
        self.motion_age_s: Optional[int] = None
        self.fault: Optional[bool] = None
        self.telemetry_at: Optional[datetime] = None
        self.raw: Dict[str, Any] = {}


class ParsedGatewayStatus:
    """Parsed gateway status message."""

    __slots__ = ("status", "uptime_s", "num_lights", "num_groups", "raw")

    def __init__(self) -> None:
        self.status: str = "online"
        self.uptime_s: Optional[int] = None
        self.num_lights: Optional[int] = None
        self.num_groups: Optional[int] = None
        self.raw: Dict[str, Any] = {}


class ParsedAck:
    """Parsed MQTT command acknowledgement."""

    __slots__ = ("request_id", "status", "target_type", "target_id", "raw")

    def __init__(self) -> None:
        self.request_id: Optional[str] = None
        self.status: Optional[str] = None
        self.target_type: Optional[str] = None
        self.target_id: Optional[str] = None
        self.raw: Dict[str, Any] = {}


class ParsedGroupState:
    """Parsed group state message."""

    __slots__ = (
        "group_id",
        "provisioning_status",
        "active_member_count",
        "members_requested",
        "members_done",
        "members_failed",
        "pending",
        "progress_pct",
        "raw",
    )

    def __init__(self) -> None:
        self.group_id: Optional[str] = None
        self.provisioning_status: Optional[str] = None
        self.active_member_count: Optional[int] = None
        self.members_requested: Optional[int] = None
        self.members_done: Optional[int] = None
        self.members_failed: Optional[int] = None
        self.pending: Optional[int] = None
        self.progress_pct: Optional[int] = None
        self.raw: Dict[str, Any] = {}


# ── Parser ────────────────────────────────────────────────────────────────────

class FloodLightMQTTParser:
    """
    Stateless MQTT message parser.

    All methods are class methods — no instantiation needed.
    """

    @classmethod
    def decode_payload(cls, raw_bytes: bytes) -> Optional[Dict[str, Any]]:
        """Decode raw MQTT payload bytes to a dict. Returns None on error."""
        try:
            return json.loads(raw_bytes.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            logger.warning("FL MQTT payload decode error: %s", exc)
            return None

    @classmethod
    def parse_light_state(cls, data: Dict[str, Any]) -> ParsedLightState:
        """
        Parse a compact or full light state message.

        Compact fields: id, p, b, m, f{en,tr,td}, s{mot,occ,age}, flt, ts
        """
        result = ParsedLightState()
        result.raw = data

        try:
            result.light_id = str(data["id"]) if "id" in data else None

            if "p" in data:
                result.power = bool(data["p"])
            if "b" in data:
                result.brightness_pct = int(data["b"])
            if "m" in data:
                raw_m = data["m"]
                if isinstance(raw_m, int):
                    result.mode = raw_m
                elif isinstance(raw_m, str) and raw_m.lstrip("-").isdigit():
                    result.mode = int(raw_m)
                else:
                    # Non-numeric string (e.g. "auto") — store as-is
                    result.mode = raw_m

            # Fencing sub-object: f.en, f.tr, f.td
            f = data.get("f", {})
            if isinstance(f, dict):
                if "en" in f:
                    result.fencing_enabled = bool(f["en"])
                if "tr" in f:
                    result.fencing_triggered = bool(f["tr"])
                if "td" in f:
                    result.fencing_trigger_duration_s = int(f["td"])

            # Sensor sub-object: s.mot, s.occ, s.age
            s = data.get("s", {})
            if isinstance(s, dict):
                if "mot" in s:
                    result.motion_detected = bool(s["mot"])
                if "occ" in s:
                    result.occupancy = bool(s["occ"])
                if "age" in s:
                    result.motion_age_s = int(s["age"])

            if "flt" in data:
                result.fault = bool(data["flt"])

            # ts: Unix ms timestamp
            if "ts" in data:
                try:
                    ts_ms = int(data["ts"])
                    result.telemetry_at = datetime.fromtimestamp(
                        ts_ms / 1000.0, tz=timezone.utc
                    )
                except (ValueError, TypeError, OSError):
                    pass

        except Exception as exc:
            logger.warning("FL MQTT light_state parse error: %s | data=%s", exc, data)

        return result

    @classmethod
    def parse_gateway_status(cls, data: Dict[str, Any]) -> ParsedGatewayStatus:
        """Parse a gateway status heartbeat message."""
        result = ParsedGatewayStatus()
        result.raw = data

        try:
            # Status can be explicit or inferred from presence of the message
            result.status = str(data.get("status", "online"))
            if "uptime" in data:
                result.uptime_s = int(data["uptime"])
            if "num_lights" in data:
                result.num_lights = int(data["num_lights"])
            if "num_groups" in data:
                result.num_groups = int(data["num_groups"])
        except Exception as exc:
            logger.warning("FL MQTT gateway_status parse error: %s", exc)

        return result

    @classmethod
    def parse_ack(cls, data: Dict[str, Any]) -> ParsedAck:
        """
        Parse a command acknowledgement message.

        Expected fields: request_id, status, (optional: id, type)
        MQTT ack statuses: accepted | completed | partial | rejected | failed
                           reporting_updated | reporting
        """
        result = ParsedAck()
        result.raw = data

        try:
            result.request_id = str(data["request_id"]) if "request_id" in data else None
            result.status = str(data.get("status", ""))
            result.target_id = str(data["id"]) if "id" in data else None
            result.target_type = str(data.get("type", ""))
        except Exception as exc:
            logger.warning("FL MQTT ack parse error: %s | data=%s", exc, data)

        return result

    @classmethod
    def parse_group_state(cls, data: Dict[str, Any], group_id: str) -> ParsedGroupState:
        """Parse a group state / provisioning progress message."""
        result = ParsedGroupState()
        result.raw = data
        result.group_id = group_id

        try:
            result.provisioning_status = str(data.get("status", ""))
            if "active" in data:
                result.active_member_count = int(data["active"])
            if "requested" in data:
                result.members_requested = int(data["requested"])
            if "done" in data:
                result.members_done = int(data["done"])
            if "failed" in data:
                result.members_failed = int(data["failed"])
            if "pending" in data:
                result.pending = int(data["pending"])
            if "progress" in data:
                result.progress_pct = int(data["progress"])
        except Exception as exc:
            logger.warning("FL MQTT group_state parse error: %s | data=%s", exc, data)

        return result
