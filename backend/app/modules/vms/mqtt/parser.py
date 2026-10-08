"""
MQTT Message Parser
===================
Responsible for safely parsing and validating incoming MQTT packets into Pydantic models.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Union
from pydantic import ValidationError

from app.modules.vms.mqtt.schemas import MQTTAlertPayload, MQTTMessageMetadata

logger = logging.getLogger(__name__)


class MQTTMessageParser:
    """Safely decodes, parses, and validates raw MQTT payloads into normalized models."""

    @staticmethod
    def parse(
        topic: str,
        payload: Union[bytes, str],
        qos: int = 0,
        retain: bool = False,
    ) -> MQTTAlertPayload:
        """
        Parse raw payload into MQTTAlertPayload.
        
        Guarantees that parsing never crashes the caller, even with malformed inputs.
        """
        # 1. Decode to UTF-8
        if isinstance(payload, bytes):
            try:
                raw_str = payload.decode("utf-8", errors="replace")
            except Exception as exc:
                logger.warning(f"Could not decode payload bytes: {exc}")
                raw_str = str(payload)
        else:
            raw_str = str(payload)

        # 2. Setup transport metadata
        metadata = MQTTMessageMetadata(
            topic=topic,
            qos=qos,
            retain=retain,
            received_at=datetime.now(timezone.utc),
        )

        # 3. Attempt JSON parse
        raw_dict: Dict[str, Any] = {}
        try:
            parsed_json = json.loads(raw_str)
            if isinstance(parsed_json, dict):
                raw_dict = parsed_json
            else:
                raw_dict = {"value": parsed_json}
        except (json.JSONDecodeError, TypeError):
            logger.debug(f"Payload on '{topic}' is not valid JSON. Preserving as raw string.")
            raw_dict = {"content": raw_str}

        # Helper to extract values checking multiple common keys (camelCase, snake_case, etc.).
        # Prefers the first key with a non-empty value, since devices often send several
        # aliases for the same field where only one is actually populated (e.g. i2v sends
        # both "snapshot":"" and "snapshotApacheUrl":"http://..." for the same image).
        def get_any_key(d: dict, keys: list) -> Any:
            fallback = None
            fallback_found = False
            for k in keys:
                if k in d:
                    if d[k] not in (None, ""):
                        return d[k]
                    if not fallback_found:
                        fallback = d[k]
                        fallback_found = True
            return fallback

        # 4. Extract common alert elements with safe fallbacks
        event_id = str(get_any_key(raw_dict, ["event_id", "eventId", "id"]) or "") or None
        camera_id = str(get_any_key(raw_dict, ["camera_id", "cameraId", "cam_id", "camId", "mappingCameraIds"]) or "") or None
        camera_name = str(get_any_key(raw_dict, ["camera_name", "cameraName", "cam_name", "camName"]) or "") or None
        alert_type = str(get_any_key(raw_dict, ["alert_type", "alertType", "type", "event_type", "eventType"]) or "mqtt_alert")
        severity = str(get_any_key(raw_dict, ["severity", "level"]) or "MEDIUM").upper()
        title = str(get_any_key(raw_dict, ["title", "subject"]) or f"MQTT Alert on {topic}")
        description = str(get_any_key(raw_dict, ["description", "message", "text"]) or raw_str)
        timestamp = str(get_any_key(raw_dict, ["alert_time", "alertTime", "timestamp", "time"]) or "") or None

        # Phase 2 event fields
        event_name = str(get_any_key(raw_dict, ["event_name", "eventName", "event"]) or "") or None
        task_name = str(get_any_key(raw_dict, ["task_name", "taskName", "task"]) or "") or None
        object_type = str(get_any_key(raw_dict, ["object_type", "objectType", "object"]) or "") or None
        zone_id = str(get_any_key(raw_dict, ["zone_id", "zoneId", "zone"]) or "") or None
        snapshot_url = str(get_any_key(raw_dict, ["snapshot_url", "snapshotUrl", "snapshot", "snapshotApacheUrl"]) or "") or None
        playback_url = str(get_any_key(raw_dict, ["playback_url", "playbackUrl", "playback", "apachePlayBackUrl"]) or "") or None
        device_ip = str(get_any_key(raw_dict, ["device_ip", "deviceIp", "ip"]) or "") or None
        event_value = str(get_any_key(raw_dict, ["event_value", "eventValue", "value"]) or "") or None

        # Normalization helper for metadata values
        def normalize_metadata_value(val: Any) -> Any:
            if isinstance(val, str):
                val_stripped = val.strip()
                if val_stripped.lower() == "true":
                    return True
                if val_stripped.lower() == "false":
                    return False
            return val

        ENVELOPE_KEYS = {
            "camera_id", "cameraId", "cam_id", "camId", "mappingCameraIds",
            "camera_name", "cameraName", "cam_name", "camName",
            "event_name", "eventName", "event",
            "alert_type", "alertType", "type", "event_type", "eventType",
            "task_name", "taskName", "task",
            "alert_time", "alertTime", "timestamp", "time",
            "severity", "level",
            "device_ip", "deviceIp", "ip",
            "zone_id", "zoneId", "zone",
            "message", "description", "text",
            "event_value", "eventValue", "value",
            "recNo", "rec_no",
            "acknowledgementRequired", "acknowledgement_required",
            "acknowledgedByUserId", "acknowledged_by_user_id",
            "snapshot", "snapshotApacheUrl", "snapshot_url", "snapshotUrl",
            "apachePlayBackUrl", "playback_url", "playbackUrl",
            "VMSServerUniqueId", "vms_server_unique_id",
            "VMSServerName", "vms_server_name",
            "ClientIds", "client_ids",
            "properties", "event_id", "id", "raw_payload", "raw_data", "metadata"
        }

        # Extract event-specific metadata dynamically (preserving null/empty values where appropriate)
        metadata_dict = {}
        for key, val in raw_dict.items():
            if key not in ENVELOPE_KEYS:
                metadata_dict[key] = normalize_metadata_value(val)

        properties = raw_dict.get("properties")
        if isinstance(properties, dict):
            for key, val in properties.items():
                if key not in ENVELOPE_KEYS:
                    metadata_dict[key] = normalize_metadata_value(val)

        raw_payload_dict = dict(raw_dict)

        # 5. Build model kwargs to merge raw dict with extracted fields, resolving duplicates
        model_kwargs = dict(raw_dict)
        model_kwargs.update({
            "event_id": event_id,
            "camera_id": camera_id,
            "camera_name": camera_name,
            "alert_type": alert_type,
            "severity": severity,
            "title": title,
            "description": description,
            "timestamp": timestamp,
            "event_name": event_name,
            "task_name": task_name,
            "object_type": object_type,
            "zone_id": zone_id,
            "snapshot_url": snapshot_url,
            "playback_url": playback_url,
            "device_ip": device_ip,
            "event_value": event_value,
            "i2v_metadata": metadata_dict,
            "raw_payload_data": raw_payload_dict,
            "raw_payload": raw_str,
            "raw_data": raw_dict,
            "metadata": metadata,
        })

        try:
            return MQTTAlertPayload(**model_kwargs)
        except ValidationError as val_err:
            logger.warning(f"Validation error parsing MQTT payload: {val_err}. Returning fallback payload.")
            # Fallback return with minimum validation requirements met
            return MQTTAlertPayload(
                alert_type="malformed_mqtt_payload",
                severity="HIGH",
                title=f"Malformed MQTT Payload on {topic}",
                description=f"Raw payload: {raw_str}. Error: {str(val_err)}",
                raw_payload=raw_str,
                raw_data=raw_dict,
                metadata=metadata,
            )
