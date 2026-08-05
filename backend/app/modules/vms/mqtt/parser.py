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

        # 4. Extract common alert elements with safe fallbacks
        event_id = str(raw_dict.get("event_id") or raw_dict.get("id") or "") or None
        camera_id = str(raw_dict.get("camera_id") or raw_dict.get("cam_id") or "") or None
        camera_name = str(raw_dict.get("camera_name") or raw_dict.get("cam_name") or "") or None
        alert_type = str(raw_dict.get("alert_type") or raw_dict.get("type") or raw_dict.get("event_type") or "mqtt_alert")
        severity = str(raw_dict.get("severity") or raw_dict.get("level") or "MEDIUM").upper()
        title = str(raw_dict.get("title") or raw_dict.get("subject") or f"MQTT Alert on {topic}")
        description = str(raw_dict.get("description") or raw_dict.get("message") or raw_dict.get("text") or raw_str)
        timestamp = str(raw_dict.get("timestamp") or raw_dict.get("time") or "") or None

        # Phase 2 event fields
        event_name = str(raw_dict.get("event_name") or raw_dict.get("event") or "") or None
        task_name = str(raw_dict.get("task_name") or raw_dict.get("task") or "") or None
        object_type = str(raw_dict.get("object_type") or raw_dict.get("object") or "") or None
        zone_id = str(raw_dict.get("zone_id") or raw_dict.get("zone") or "") or None
        snapshot_url = str(raw_dict.get("snapshot_url") or raw_dict.get("snapshot") or "") or None
        playback_url = str(raw_dict.get("playback_url") or raw_dict.get("playback") or "") or None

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
