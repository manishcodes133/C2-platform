"""
Reporting Configuration Service.
"""

from __future__ import annotations

import logging
import uuid
from typing import Any, Dict

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.flood_light.models.gateway import FloodLightGateway
from app.modules.flood_light.schemas.gateway import ReportingConfig

logger = logging.getLogger(__name__)


class ReportingService:
    """Manages gateway reporting configuration via MQTT."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def build_reporting_payload(
        self,
        request_id: str,
        config: ReportingConfig,
    ) -> Dict[str, Any]:
        """
        Build the MQTT reporting configuration payload per the DYNASAS spec.

        Fields: fmt, co, lp_ms, chg_pct, gw_ms, grp_ms
        """
        payload: Dict[str, Any] = {"request_id": request_id}
        data = config.model_dump(exclude_none=True)
        payload.update(data)
        return payload

    async def update_gateway_reporting_config(
        self,
        gateway_db_id: uuid.UUID,
        config: ReportingConfig,
    ) -> FloodLightGateway:
        """
        Persist the reporting config to the DB (called after MQTT ACK confirms
        the config was applied on the gateway).
        """
        gw = await self.db.get(FloodLightGateway, gateway_db_id)
        if gw is None:
            raise ValueError(f"Gateway not found: {gateway_db_id}")

        # Merge with existing config (only update specified fields)
        existing = dict(gw.reporting_config or {})
        existing.update(config.model_dump(exclude_none=True))
        gw.reporting_config = existing

        # Update telemetry format if fmt was specified
        if config.fmt is not None:
            gw.telemetry_format = config.fmt

        await self.db.commit()
        await self.db.refresh(gw)
        logger.info("FL gateway reporting config updated id=%s", gateway_db_id)
        return gw
