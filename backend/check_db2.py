import asyncio
import json
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.core.database import async_session_maker
from app.modules.pids.models.map_config import PIDSMapZone, PIDSMapPath, PIDSZoneUploadMeta

async def main():
    async with async_session_maker() as session:
        result = await session.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.is_active == True)
        )
        meta = result.scalar_one_or_none()
        
        if not meta:
            with open("db_dump.json", "w") as f:
                json.dump({"error": "No active meta"}, f)
            return
            
        out = {
            "meta_id": str(meta.id),
            "total_zones": meta.total_zones,
            "zones": []
        }
        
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
            z_dict = {
                "zone_number": z.zone_number,
                "name": z.name,
                "paths": []
            }
            for p in z.paths:
                z_dict["paths"].append({
                    "path_name": p.path_name,
                    "sequence_no": p.sequence_no,
                    "is_enabled": p.is_enabled,
                    "start": {"point_number": p.start_point.point_number, "lat": p.start_point.latitude, "lon": p.start_point.longitude},
                    "end": {"point_number": p.end_point.point_number, "lat": p.end_point.latitude, "lon": p.end_point.longitude}
                })
            out["zones"].append(z_dict)

        with open("db_dump.json", "w") as f:
            json.dump(out, f, indent=2)

if __name__ == "__main__":
    asyncio.run(main())
