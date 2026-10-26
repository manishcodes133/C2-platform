from app.deps import get_current_user_claims
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.schemas import ReceiverLocationRead
from app.services.receiver_location_service import list_receiver_locations

router = APIRouter(prefix="/api/receiver-locations", tags=["receiver-locations"])


@router.get("", response_model=list[ReceiverLocationRead])
async def get_receiver_locations(db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims)):
    """Retrieve receiver locations from database."""
    rows = await list_receiver_locations(db)
    return rows
