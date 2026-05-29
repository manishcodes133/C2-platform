"""Check all model tables vs actual DB columns."""
import asyncio
import sys
sys.path.insert(0, ".")
from app.database import AsyncSessionLocal
from app.models import Asset, JammerProfile, DirectionFinderProfile
from sqlalchemy import text

async def check_table(db, model_class):
    table_name = model_class.__tablename__
    r = await db.execute(text(
        f"SELECT column_name FROM information_schema.columns "
        f"WHERE table_name='{table_name}' ORDER BY ordinal_position"
    ))
    db_cols = {row[0] for row in r.fetchall()}
    model_cols = {c.name for c in model_class.__table__.columns}
    missing = model_cols - db_cols
    if missing:
        print(f"  MISSING {table_name}: {sorted(missing)}")
    else:
        print(f"  OK {table_name}: schema matches")

async def run():
    async with AsyncSessionLocal() as db:
        print("Schema check:")
        await check_table(db, Asset)
        await check_table(db, JammerProfile)
        await check_table(db, DirectionFinderProfile)

asyncio.run(run())
