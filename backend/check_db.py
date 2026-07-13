import asyncio
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.core.database import async_session_maker
from app.modules.pids.models.map_config import PIDSMapZone, PIDSMapPath, PIDSZoneUploadMeta

async def main():
    async with async_session_maker() as session:
        # Get active meta
        result = await session.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.is_active == True)
        )
        meta = result.scalar_one_or_none()
        
        if not meta:
            print("No active meta found")
            return
            
        print(f"Meta ID: {meta.id}, Total Zones: {meta.total_zones}")
        
        # Get zones
        result = await session.execute(
            select(PIDSMapZone)
            .where(PIDSMapZone.meta_id == meta.id)
            .options(
                selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.start_point),
                selectinload(PIDSMapZone.paths).selectinload(PIDSMapPath.end_point)
            )
            .order_by(PIDSMapZone.zone_number)
        )
        zones = result.scalars().all()
        
        for z in zones:
            print(f"Zone Number: {z.zone_number}, Name: {z.name}")
            for p in z.paths:
                print(f"  Path: {p.path_name}, Seq: {p.sequence_no}, Enabled: {p.is_enabled}")
                print(f"    Start: Pt {p.start_point.point_number} ({p.start_point.latitude}, {p.start_point.longitude})")
                print(f"    End: Pt {p.end_point.point_number} ({p.end_point.latitude}, {p.end_point.longitude})")

if __name__ == "__main__":
    asyncio.run(main())
