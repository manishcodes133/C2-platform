import asyncio
from app.database import AsyncSessionLocal
from sqlalchemy import select
from app.models import User, Role

async def check_users():
    async with AsyncSessionLocal() as session:
        result = await session.execute(select(User))
        users = result.scalars().all()
        print(f"Found {len(users)} users:")
        for u in users:
            print(f" - {u.username} (id={u.id}, role_id={u.role_id})")

if __name__ == "__main__":
    asyncio.run(check_users())
