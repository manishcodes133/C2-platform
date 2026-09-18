from fastapi import APIRouter, Depends , WebSocket
from sqlalchemy.ext.asyncio import AsyncSession

# from core.security import require_tracking_write
from microservices.trackfit.websocket.manager  import manager

from microservices.trackfit.db.session import get_db
# from core.security import get_current_user
from microservices.trackfit.core.security import get_current_user
from microservices.trackfit.schemas.location import LocationCreate
from microservices.trackfit.services.location_service import save_location


router = APIRouter(
    prefix="/api/v1/locations",
    tags=["TrackFit Locations"],
)


@router.post("")
async def create_location(
    data: LocationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["sub"]

    location = await save_location(
        db=db,
        data=data,
        user_id=user_id,
    )

    return {
        "id": str(location.id),
        "userId": user_id,
        "status": "stored",
    }


@router.websocket("/ws/locations")
async def location_websocket(websocket: WebSocket):
    await manager.connect(websocket)

    try:
        while True:
            await websocket.receive_text()
    except Exception:
        manager.disconnect(websocket)