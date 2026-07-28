import asyncio
from sqlalchemy import text
from app.database import engine

async def run():
    async with engine.begin() as conn:
        print("Running alter table...")
        try:
            await conn.execute(text("ALTER TABLE pids_zone_upload_meta ADD COLUMN IF NOT EXISTS asset_id UUID REFERENCES assets(id) ON DELETE CASCADE"))
            await conn.execute(text("ALTER TABLE pids_devices ADD COLUMN IF NOT EXISTS asset_id UUID REFERENCES assets(id) ON DELETE CASCADE"))
            print("Successfully added asset_id columns")
        except Exception as e:
            print(f"Error or already exists: {e}")

if __name__ == "__main__":
    asyncio.run(run())
