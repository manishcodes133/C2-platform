from app.database import get_db
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

# from app.database.session import get_db
from app.repositories.alert_repository import AlertRepository
from app.services.alert_service import AlertService


def get_alert_service(
    db: AsyncSession = Depends(get_db),
) -> AlertService:
    repository = AlertRepository(db)
    return AlertService(repository)