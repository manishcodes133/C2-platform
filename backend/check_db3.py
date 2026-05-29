import asyncio
import sys
sys.path.insert(0, '.')
from app.database import AsyncSessionLocal
from sqlalchemy import text

async def check():
    async with AsyncSessionLocal() as db:
        # Check DF port column
        r = await db.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name='direction_finder_profiles' AND column_name='port'"
        ))
        row = r.fetchone()
        print("DF port column:", row)

        # Try a direct asset insert to verify it works
        try:
            r2 = await db.execute(text(
                "INSERT INTO assets (id, name, type, status, lat, lon, range_m) "
                "VALUES (gen_random_uuid(), 'TEST_RADAR', 'RADAR', 'ACTIVE', 28.6, 77.2, 10000) "
                "RETURNING id, name, type, lat, lon"
            ))
            row2 = r2.fetchone()
            print("Direct INSERT test:", row2)
            await db.rollback()  # Don't keep the test row
        except Exception as e:
            print("Direct INSERT failed:", e)
            await db.rollback()

asyncio.run(check())
