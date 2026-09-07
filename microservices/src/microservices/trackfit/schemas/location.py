from datetime import datetime

from pydantic import BaseModel, Field

class LocationCreate(BaseModel):
    # userId: str = Field(
    #     min_length=1,
    #     max_length=100,
    # )

    latitude: float = Field(
        ge=-90,
        le=90,
    )

    longitude: float = Field(
        ge=-180,
        le=180,
    )

    speed: float | None = Field(
        default=None,
        ge=0,
    )

    bearing: float | None = Field(
        default=None,
        ge=0,
        le=360,
    )

    altitude: float | None = None

    batteryLevel: int | None = Field(
        default=None,
        ge=0,
        le=100,
    )

    isCharging: bool | None = None

    timestamp: datetime

    trackingStatus: str