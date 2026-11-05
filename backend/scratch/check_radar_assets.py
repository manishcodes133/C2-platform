import asyncio
import sys
from app.database import AsyncSessionLocal
from app.models import Asset
from sqlalchemy import select
from geoalchemy2.shape import to_shape

async def check():
    async with AsyncSessionLocal() as session:
        res = await session.execute(select(Asset))
        assets = res.scalars().all()
        for a in assets:
            if (a.type or "").upper() == "RADAR":
                loc_pt = None
                try:
                    if getattr(a, "location", None) is not None:
                        loc_pt = to_shape(a.location)
                except Exception as e:
                    loc_pt = f"err: {e}"
                print(f"ID={a.id} | NAME='{a.name}' | PORT={a.tcp_port} | LAT={a.latitude} | LON={a.longitude} | LOC={loc_pt} | STATUS={a.status}")

if __name__ == "__main__":
    asyncio.run(check())
