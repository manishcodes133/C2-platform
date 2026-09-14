"""
Command Service — request_id generation and MQTT ACK correlation.

Every command sent to a ModEdge gateway has a unique request_id.
This service creates the command record, generates the request_id,
and processes MQTT ACKs when they arrive.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.models.command import FloodLightCommand
from app.modules.flood_light.mqtt.parser import ParsedAck

logger = logging.getLogger(__name__)

# ── Command type constants ────────────────────────────────────────────────────
CMD_ON = "ON"
CMD_OFF = "OFF"
CMD_BRIGHTNESS = "BRIGHTNESS"
CMD_FENCING = "FENCING"
CMD_AUTO_OFF = "AUTO_OFF"
CMD_AUTO_RESUME = "AUTO_RESUME"
CMD_GROUP_PROVISION = "GROUP_PROVISION"
CMD_GROUP_OPERATE = "GROUP_OPERATE"
CMD_REPORTING_UPDATE = "REPORTING_UPDATE"
CMD_GATEWAY_STATUS = "GATEWAY_STATUS"


def generate_request_id(target_type: str, target_id: Optional[str] = None) -> str:
    """
    Generate a unique, human-readable request ID.

    Format:
      REQ-L{light_id}-{uuid4_hex[:8]}   for light commands
      REQ-G{group_id}-{uuid4_hex[:8]}   for group commands
      REQ-GW-{uuid4_hex[:8]}            for gateway commands
    """
    suffix = uuid.uuid4().hex[:8].upper()
    if target_type == "light" and target_id:
        return f"REQ-L{target_id}-{suffix}"
    elif target_type == "group" and target_id:
        return f"REQ-G{target_id}-{suffix}"
    elif target_type == "gateway":
        return f"REQ-GW-{suffix}"
    else:
        return f"REQ-{target_type.upper()}-{suffix}"


class CommandService:
    """Manages FloodLightCommand records and ACK correlation."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_command(
        self,
        gateway_db_id: uuid.UUID,
        target_type: str,
        target_id: Optional[str],
        command_type: str,
        payload: Dict[str, Any],
    ) -> FloodLightCommand:
        """
        Create a new command record with a generated request_id.
        Status starts as "pending".
        """
        request_id = generate_request_id(target_type, target_id)
        cmd = FloodLightCommand(
            request_id=request_id,
            gateway_id=gateway_db_id,
            target_type=target_type,
            target_id=target_id,
            command_type=command_type,
            payload=payload,
            status="pending",
            initiated_at=datetime.now(timezone.utc),
        )
        self.db.add(cmd)
        await self.db.commit()
        await self.db.refresh(cmd)
        logger.info(
            "FL command created request_id=%s type=%s target=%s/%s",
            request_id,
            command_type,
            target_type,
            target_id,
        )
        return cmd

    async def get_by_request_id(
        self, request_id: str
    ) -> Optional[FloodLightCommand]:
        result = await self.db.execute(
            select(FloodLightCommand).where(
                FloodLightCommand.request_id == request_id
            )
        )
        return result.scalar_one_or_none()

    async def handle_ack(self, parsed: ParsedAck) -> Optional[FloodLightCommand]:
        """
        Process a MQTT ACK and update the corresponding command record.

        MQTT ack statuses → command status mapping:
          accepted          → accepted
          completed         → completed
          partial           → partial
          rejected          → rejected
          failed            → failed
          reporting_updated → completed
          reporting         → completed
        """
        if not parsed.request_id:
            return None

        cmd = await self.get_by_request_id(parsed.request_id)
        if cmd is None:
            logger.warning(
                "FL MQTT ack for unknown request_id=%s", parsed.request_id
            )
            return None

        # Map MQTT status to internal status
        mqtt_status = (parsed.status or "").lower()
        STATUS_MAP = {
            "accepted": "accepted",
            "completed": "completed",
            "partial": "partial",
            "rejected": "rejected",
            "failed": "failed",
            "reporting_updated": "completed",
            "reporting": "completed",
        }
        new_status = STATUS_MAP.get(mqtt_status, mqtt_status)

        now = datetime.now(timezone.utc)
        cmd.status = new_status
        cmd.mqtt_status = parsed.status
        cmd.ack_payload = parsed.raw

        if cmd.acked_at is None:
            cmd.acked_at = now
        if new_status in ("completed", "partial", "rejected", "failed"):
            cmd.completed_at = now

        await self.db.commit()
        await self.db.refresh(cmd)

        logger.info(
            "FL command acked request_id=%s mqtt_status=%s → status=%s",
            parsed.request_id,
            parsed.status,
            new_status,
        )
        return cmd

    async def list_recent_commands(
        self,
        gateway_db_id: Optional[uuid.UUID] = None,
        limit: int = 50,
    ) -> list[FloodLightCommand]:
        stmt = select(FloodLightCommand).order_by(
            FloodLightCommand.initiated_at.desc()
        )
        if gateway_db_id:
            stmt = stmt.where(FloodLightCommand.gateway_id == gateway_db_id)
        stmt = stmt.limit(limit)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())
