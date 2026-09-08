import asyncio
from app.database import AsyncSessionLocal
from app.models import Alert
from sqlalchemy import select

async def main():
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Alert.id, Alert.created_at, Alert.updated_at).limit(5))
        for row in result.all():
            print(f"ID: {row.id}, created: {row.created_at}, updated: {row.updated_at}")

asyncio.run(main())
