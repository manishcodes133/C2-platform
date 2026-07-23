import asyncio
import os
import sys

# Add backend directory to sys.path
sys.path.append(os.path.abspath("E:/Documents/c2-platform/backend"))

from app.database import AsyncSessionLocal
from sqlalchemy import select, func
from app.modules.pids.models.map_config import PIDSZoneUploadMeta

async def main():
    async with AsyncSessionLocal() as db:
        stmt = select(PIDSZoneUploadMeta.id, PIDSZoneUploadMeta.asset_id, PIDSZoneUploadMeta.is_active)
        rows = (await db.execute(stmt)).all()
        print(f"Found {len(rows)} map configs:")
        for r in rows:
            print(f"ID={r.id}, asset_id={r.asset_id}, is_active={r.is_active}")

if __name__ == "__main__":
    asyncio.run(main())
