from sqlalchemy.ext.asyncio import AsyncSession

from microservices.trackfit.models.location import Location
from microservices.trackfit.schemas.location import LocationCreate


async def save_location(
    db: AsyncSession,
    data: LocationCreate,
    user_id: str,
) -> Location:

    location = Location(
        user_id=user_id,
        latitude=data.latitude,
        longitude=data.longitude,
        speed=data.speed,
        bearing=data.bearing,
        altitude=data.altitude,
        battery_level=data.batteryLevel,
        is_charging=data.isCharging,
        timestamp=data.timestamp,
        tracking_status=data.trackingStatus,
    )

    db.add(location)

    await db.commit()
    await db.refresh(location)

    return location