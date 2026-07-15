from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import ElectricFenceStatus

async def list_electric_fence_statuses(db: AsyncSession):
    rows = await db.execute(select(ElectricFenceStatus))
    return rows.scalars().all()

async def get_electric_fence_status(asset_id, db: AsyncSession):
    return await db.get(ElectricFenceStatus, asset_id)