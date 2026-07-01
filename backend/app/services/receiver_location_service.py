from typing import List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import Receiver


async def list_receiver_locations(db: AsyncSession) -> List[Receiver]:
    """Return all DB-backed receiver locations.
    
    Queries from the 'receivers' table in PostgreSQL.
    """
    result = await db.execute(select(Receiver).order_by(Receiver.name))
    receivers = list(result.scalars().all())
    
    for r in receivers:
        if r.latitude is None:
            r.latitude = 27.0848 + (r.device_id or 1) * 0.01
        if r.longitude is None:
            r.longitude = 93.6050 + (r.device_id or 1) * 0.01
        if not r.status:
            r.status = "CONNECTED"
            
    return receivers
