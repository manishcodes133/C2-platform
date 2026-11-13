from uuid import UUID

from app.models import Alert
from app.schemas import AlertRead
from sqlalchemy import select, func,cast, update
from sqlalchemy.ext.asyncio import AsyncSession
from geoalchemy2 import Geometry

from app.models import AlertAssignment


class AlertRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_assigned_to_user(
        self,
        user_id: UUID,
    ):
        query = (
            select(
                Alert,
                func.ST_Y(
                    cast(Alert.location, Geometry)
                ).label("latitude"),
                func.ST_X(
                    cast(Alert.location, Geometry)
                ).label("longitude"),
            )
            .join(
                AlertAssignment,
                AlertAssignment.alert_id == Alert.id
            )
            .where(
                AlertAssignment.user_id == user_id
            )
            .order_by(Alert.created_at.desc())
        )

        result = await self.db.execute(query)

        rows = result.all()

        response = []

        for alert, latitude, longitude in rows:
            alert_data = {
                "id": alert.id,
                "asset_id": alert.asset_id,
                "alert_name": alert.alert_name,
                "alert_type": alert.alert_type,
                "severity": alert.severity,
                "status": alert.status,
                "description": alert.description,
                "acknowledged_by": alert.acknowledged_by,
                # "acknowledged_by_name": alert.acknowledged_by_name,
                "acknowledged_at": alert.acknowledged_at,
                "latitude": latitude,
                "longitude": longitude,
                "created_at": alert.created_at,
                "updated_at": alert.updated_at,
                "last_seen": alert.last_seen,
                "confidence": alert.confidence,
                "occurrence_count": alert.occurrence_count,
                "other": alert.other,
            }

            response.append(AlertRead(**alert_data))

        return response

    async def acknowledge_alert2(
        self,
        alert_id: UUID,
        user_id: UUID,
    ) -> bool:

        query = (
            update(AlertAssignment)
            .where(
                AlertAssignment.alert_id == alert_id,
                AlertAssignment.user_id == user_id,
            )
            .values(acknowledged=True)
            .returning(AlertAssignment.alert_id)
        )

        result = await self.db.execute(query)

        acknowledged_alert = result.scalar_one_or_none()

        if acknowledged_alert is None:
            return False

        await self.db.commit()

        return True   