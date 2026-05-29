"""Apply missing DB column patches immediately without restarting the server."""
import asyncio
import sys
sys.path.insert(0, ".")
from app.database import AsyncSessionLocal
from sqlalchemy import text

PATCHES = [
    "ALTER TABLE direction_finder_profiles ADD COLUMN IF NOT EXISTS port INTEGER",
]

async def run():
    async with AsyncSessionLocal() as db:
        for patch in PATCHES:
            try:
                await db.execute(text(patch))
                await db.commit()
                print(f"  APPLIED: {patch}")
            except Exception as e:
                await db.rollback()
                print(f"  SKIP (non-fatal): {e}")
    print("Done.")

asyncio.run(run())
