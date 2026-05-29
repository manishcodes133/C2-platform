import asyncio
import sys
sys.path.insert(0, '.')
from app.database import AsyncSessionLocal
from sqlalchemy import text

async def check():
    async with AsyncSessionLocal() as db:
        # Check if assets table exists
        r = await db.execute(text(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_name='assets' ORDER BY ordinal_position"
        ))
        rows = r.fetchall()
        print("ASSETS TABLE COLUMNS:")
        for row in rows:
            print(f"  {row[0]}: {row[1]}")

        # Check PostGIS
        try:
            r2 = await db.execute(text("SELECT PostGIS_Version()"))
            print("PostGIS version:", r2.scalar())
        except Exception as e:
            print("PostGIS NOT available:", e)

        # Count assets
        try:
            r3 = await db.execute(text("SELECT COUNT(*) FROM assets"))
            print("Asset count:", r3.scalar())
        except Exception as e:
            print("Asset count error:", e)

        # Try a simple insert test
        try:
            r4 = await db.execute(text(
                "SELECT ST_AsText(ST_GeomFromText('POINT(77.2 28.6)', 4326))"
            ))
            print("PostGIS POINT test:", r4.scalar())
        except Exception as e:
            print("PostGIS POINT test failed:", e)

asyncio.run(check())
