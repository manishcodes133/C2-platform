"""Alarm read/ack service."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..models import PIDSAlarm, PIDSAlarmHistory, PIDSDevice
from ..schemas import (
    AlarmAcknowledge,
    AlarmDetail,
    AlarmEventRead,
    AlarmListItem,
    AlarmListResponse,
    GlobalAlarmEventRead,
    PageMeta,
)
from ..websocket import broadcaster


def _to_list_item(alarm: PIDSAlarm) -> AlarmListItem:
    device = alarm.device
    zone_name = alarm.device.zone_id and None
    payload = alarm.payload or {}
    locations = payload.get("locations", [])
    lat = locations[0].get("latitude") if locations else None
    lng = locations[0].get("longitude") if locations else None
    alt = locations[0].get("altitude") if locations else None

    # Check for historical device snapshot in payload if present, else fallback to current device
    snapshot = payload.get("device_snapshot") or {}
    dev_name = snapshot.get("name") or device.name
    dev_model = snapshot.get("model") or device.model
    dev_family = snapshot.get("family") or device.family

    return AlarmListItem(
        id=alarm.id,
        device_id=alarm.device_id,
        device_name=dev_name,
        device_family=dev_family,
        device_model=dev_model,
        network_manager_id=device.network_manager_id,
        asset_id=device.asset_id,
        zone_id=alarm.zone_id,
        zone_name=zone_name,
        point=alarm.point,
        category=alarm.category,
        severity=alarm.severity,
        status=alarm.status,
        alarm_type=alarm.alarm_type,
        is_tamper=bool(alarm.is_tamper),
        sdk_message_type=payload.get("sdk_message_type"),
        location_distance_m=alarm.location_distance_m,
        location_side=alarm.location_side,
        latitude=lat,
        longitude=lng,
        altitude=alt,
        acknowledged_by=alarm.acknowledged_by,
        acknowledged_at=alarm.acknowledged_at,
        raised_at=alarm.raised_at,
        cleared_at=alarm.cleared_at,
    )


class AlarmService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_alarms(
        self,
        *,
        limit: int = 100,
        offset: int = 0,
        status: str | None = None,
        severity: str | None = None,
        category: str | None = None,
        device_id: UUID | None = None,
        unit_ids: list[int] | None = None,
        search: str | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> AlarmListResponse:
        stmt = select(PIDSAlarm).options(selectinload(PIDSAlarm.device))
        conditions = []
        if status:
            conditions.append(PIDSAlarm.status == status)
        if severity:
            conditions.append(PIDSAlarm.severity == severity)
        if category:
            conditions.append(PIDSAlarm.category == category)
        if device_id is not None:
            conditions.append(PIDSAlarm.device_id == device_id)
        if since is not None:
            conditions.append(PIDSAlarm.raised_at >= since)
        if until is not None:
            conditions.append(PIDSAlarm.raised_at <= until)
        if search:
            stmt = stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id)
            conditions.append(
                or_(
                    PIDSAlarm.alarm_type.ilike(f"%{search}%"),
                    PIDSDevice.name.ilike(f"%{search}%")
                )
            )
        elif unit_ids is not None:
            stmt = stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id)

        if unit_ids is not None:
            conditions.append(PIDSDevice.network_manager_id.in_(unit_ids))

        if conditions:
            stmt = stmt.where(*conditions)

        total_stmt = select(func.count()).select_from(
            stmt.with_only_columns(PIDSAlarm.id).subquery()
        )
        total = (await self.db.execute(total_stmt)).scalar_one()

        rows = (
            await self.db.execute(
                stmt.order_by(PIDSAlarm.raised_at.desc()).limit(limit).offset(offset)
            )
        ).scalars().all()

        return AlarmListResponse(
            items=[_to_list_item(a) for a in rows],
            meta=PageMeta(total=int(total), limit=limit, offset=offset),
        )

    async def get_alarm(self, alarm_id: UUID) -> AlarmDetail | None:
        stmt = (
            select(PIDSAlarm)
            .options(selectinload(PIDSAlarm.device))
            .where(PIDSAlarm.id == alarm_id)
        )
        alarm = (await self.db.execute(stmt)).scalar_one_or_none()
        if alarm is None:
            return None
        device = alarm.device
        payload = alarm.payload or {}
        snapshot = payload.get("device_snapshot") or {}
        dev_name = snapshot.get("name") or device.name
        dev_model = snapshot.get("model") or device.model
        dev_family = snapshot.get("family") or device.family

        return AlarmDetail(
            id=alarm.id,
            device_id=alarm.device_id,
            device_name=dev_name,
            device_family=dev_family,
            device_model=dev_model,
            network_manager_id=device.network_manager_id,
            asset_id=device.asset_id,
            zone_id=alarm.zone_id,
            zone_name=None,
            point=alarm.point,
            category=alarm.category,
            severity=alarm.severity,
            status=alarm.status,
            alarm_type=alarm.alarm_type,
            is_tamper=alarm.is_tamper,
            sdk_message_type=payload.get("sdk_message_type"),
            location_distance_m=alarm.location_distance_m,
            location_side=alarm.location_side,
            acknowledged_by=alarm.acknowledged_by,
            acknowledged_at=alarm.acknowledged_at,
            raised_at=alarm.raised_at,
            cleared_at=alarm.cleared_at,
            description=alarm.description,
            comment=alarm.comment,
            payload=payload,
            latitude=device.latitude,
            longitude=device.longitude,
            updated_at=alarm.updated_at,
        )

    async def acknowledge(
        self, alarm_id: UUID, user_id: UUID, patch: AlarmAcknowledge
    ) -> AlarmDetail | None:
        alarm = (
            await self.db.execute(
                select(PIDSAlarm)
                .options(selectinload(PIDSAlarm.device))
                .where(PIDSAlarm.id == alarm_id)
            )
        ).scalar_one_or_none()
        if alarm is None:
            return None
        if alarm.acknowledged_at is not None:
            return await self.get_alarm(alarm_id)

        now = datetime.now(timezone.utc)
        alarm.acknowledged_by = user_id
        alarm.acknowledged_at = now
        alarm.status = "ACKNOWLEDGED"
        alarm.comment = patch.comment
        alarm.updated_at = now
        import uuid
        history = PIDSAlarmHistory(
            id=uuid.uuid4(),
            alarm_id=alarm.id,
            event_type="ACKNOWLEDGED",
            actor_id=user_id,
            at=now,
            detail={"comment": patch.comment} if patch.comment else {},
        )
        self.db.add(history)

        # Sync linked Global Alert if present
        try:
            from app.models import Alert
            from app.services.alert_service import get_alert_by_id
            from app.core.websocket_manager import manager as global_manager

            g_res = await self.db.execute(
                select(Alert).where(Alert.other["pids_alarm_id"].astext == str(alarm_id))
            )
            g_alert = g_res.scalar_one_or_none()
            if g_alert and g_alert.status == "NEW":
                g_alert.status = "ACKNOWLEDGED"
                g_alert.acknowledged_by = user_id
                g_alert.acknowledged_at = now
                await self.db.flush()
                g_alert_data = await get_alert_by_id(self.db, g_alert.id)
                await global_manager.broadcast({
                    "event": "alert_acknowledged",
                    "alert": g_alert_data,
                })
        except Exception as e:
            import logging
            logging.getLogger(__name__).warning(f"Failed to sync Global Alert acknowledge from PIDS: {e}")

        await self.db.commit()

        detail = await self.get_alarm(alarm_id)
        if detail is not None:
            await broadcaster.broadcast(
                "pids.alarm.acknowledged",
                {
                    "id": str(alarm.id),
                    "acknowledged_by": str(user_id),
                    "acknowledged_at": now.isoformat(),
                    "status": alarm.status,
                    "cleared_at": alarm.cleared_at.isoformat() if alarm.cleared_at else None,
                },
            )
            # Create a history payload that mimics the GlobalAlarmEventRead format
            await broadcaster.broadcast(
                "pids.alarm.history",
                {
                    "id": str(history.id),
                    "alarm_id": str(alarm.id),
                    "event_type": history.event_type,
                    "at": history.at.isoformat(),
                    "device_id": str(detail.device_id),
                    "device_name": detail.device_name,
                    "point": detail.point,
                    "category": detail.category,
                    "alarm_type": detail.alarm_type,
                    "severity": detail.severity,
                    "detail": history.detail,
                }
            )
        return detail

    async def alarm_history(self, alarm_id: UUID) -> list[AlarmEventRead]:
        rows = (
            await self.db.execute(
                select(PIDSAlarmHistory)
                .where(PIDSAlarmHistory.alarm_id == alarm_id)
                .order_by(PIDSAlarmHistory.at.asc())
            )
        ).scalars().all()
        return [AlarmEventRead.model_validate(r) for r in rows]

    async def recent_global_history(self, limit: int = 20, unit_ids: list[int] | None = None) -> list[GlobalAlarmEventRead]:
        stmt = (
            select(PIDSAlarmHistory, PIDSAlarm, PIDSDevice)
            .join(PIDSAlarm, PIDSAlarm.id == PIDSAlarmHistory.alarm_id)
            .join(PIDSDevice, PIDSDevice.id == PIDSAlarm.device_id)
            .order_by(PIDSAlarmHistory.at.desc())
        )
        if unit_ids is not None:
            stmt = stmt.where(PIDSDevice.network_manager_id.in_(unit_ids))
        stmt = stmt.limit(limit)
        rows = (await self.db.execute(stmt)).all()
        results = []
        for history, alarm, device in rows:
            detail = history.detail or {}
            snapshot = detail.get("device_snapshot") or (alarm.payload or {}).get("device_snapshot") or {}
            dev_name = snapshot.get("name") or device.name
            dev_model = snapshot.get("model") or device.model
            dev_family = snapshot.get("family") or device.family

            results.append(
                GlobalAlarmEventRead(
                    id=history.id,
                    alarm_id=history.alarm_id,
                    event_type=history.event_type,
                    at=history.at,
                    device_id=device.id,
                    device_name=dev_name,
                    device_model=dev_model,
                    device_family=dev_family,
                    network_manager_id=device.network_manager_id,
                    asset_id=device.asset_id,
                    point=alarm.point,
                    category=alarm.category,
                    alarm_type=alarm.alarm_type,
                    severity=alarm.severity,
                    detail=detail,
                )
            )
        return results

    async def severity_breakdown(self, unit_ids: list[int] | None = None) -> dict[str, int]:
        stmt = select(PIDSAlarm.severity, func.count(PIDSAlarm.id)).where(PIDSAlarm.status == "ACTIVE")
        if unit_ids is not None:
            stmt = stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id).where(PIDSDevice.network_manager_id.in_(unit_ids))
        stmt = stmt.group_by(PIDSAlarm.severity)
        
        rows = (await self.db.execute(stmt)).all()
        return {sev: int(cnt) for sev, cnt in rows}
