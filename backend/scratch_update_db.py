import asyncio
import os
import sys

sys.path.append(os.path.abspath("E:/Documents/c2-platform/backend"))

from app.database import AsyncSessionLocal
from sqlalchemy import select, update
from app.modules.pids.models.map_config import PIDSZoneUploadMeta
from app.models.asset import AssetRecord

async def main():
    async with AsyncSessionLocal() as db:
        # Get the first asset ID, likely FiberPatrol if it's the main PIDS asset
        stmt = select(AssetRecord.id).where(AssetRecord.type == "PIDS_NODE").limit(2)
        assets = (await db.execute(stmt)).scalars().all()
        if not assets:
            print("No assets found")
            return
            
        # Let's see which asset is FiberPatrol and which is FlexZone
        # Actually let's just print the names
        stmt_names = select(AssetRecord).where(AssetRecord.type == "PIDS_NODE")
        all_assets = (await db.execute(stmt_names)).scalars().all()
        fiberpatrol_id = None
        for a in all_assets:
            print(f"Asset: {a.name} - {a.id}")
            if "FiberPatrol" in a.name or "fiber" in a.name.lower():
                fiberpatrol_id = a.id
                
        if not fiberpatrol_id:
            fiberpatrol_id = assets[0]
            
        print(f"Assigning configs with NULL asset_id to {fiberpatrol_id}")
        
        # Update
        stmt_update = update(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id == None).values(asset_id=fiberpatrol_id)
        res = await db.execute(stmt_update)
        await db.commit()
        print(f"Updated {res.rowcount} configs")

if __name__ == "__main__":
    asyncio.run(main())
