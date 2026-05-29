"""Check direction_finder_profiles columns vs model columns."""
import asyncio
import sys
sys.path.insert(0, ".")
from app.database import AsyncSessionLocal
from app.models import DirectionFinderProfile
from sqlalchemy import text, inspect

async def run():
    async with AsyncSessionLocal() as db:
        # Actual DB columns
        r = await db.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name='direction_finder_profiles' ORDER BY ordinal_position"
        ))
        db_cols = {row[0] for row in r.fetchall()}
        print("DB columns:", sorted(db_cols))

        # Model columns
        model_cols = {c.name for c in DirectionFinderProfile.__table__.columns}
        print("Model columns:", sorted(model_cols))

        missing_in_db = model_cols - db_cols
        extra_in_db = db_cols - model_cols
        print("\nMissing in DB (need ALTER TABLE ADD COLUMN):", sorted(missing_in_db))
        print("Extra in DB (not in model):", sorted(extra_in_db))

asyncio.run(run())
