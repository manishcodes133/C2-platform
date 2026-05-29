import asyncio
import sys
sys.path.insert(0, '.')
from app.database import AsyncSessionLocal
from sqlalchemy import text

async def check():
    async with AsyncSessionLocal() as db:
        # Check alerts table
        r = await db.execute(text(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_name='alerts' ORDER BY ordinal_position"
        ))
        rows = r.fetchall()
        print("ALERTS TABLE COLUMNS:")
        for row in rows:
            print(f"  {row[0]}: {row[1]}")

        # Check direction_finder_profiles table
        r2 = await db.execute(text(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_name='direction_finder_profiles' ORDER BY ordinal_position"
        ))
        rows2 = r2.fetchall()
        print("\nDIRECTION_FINDER_PROFILES TABLE COLUMNS:")
        for row in rows2:
            print(f"  {row[0]}: {row[1]}")

asyncio.run(check())
