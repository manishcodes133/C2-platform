from fastapi import APIRouter
from app.schemas import ReceiverLocationRead
from app.services.receiver_location_service import list_receiver_locations

router = APIRouter(prefix="/api/receiver-locations", tags=["receiver-locations"])


@router.get("", response_model=list[ReceiverLocationRead])
async def get_receiver_locations():
    rows = list_receiver_locations()
    return rows
