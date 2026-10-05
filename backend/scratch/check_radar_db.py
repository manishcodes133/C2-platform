import asyncio
import app.modules.vms.models
from app.database import AsyncSessionLocal
from sqlalchemy import text

async def check():
    async with AsyncSessionLocal() as s:
        res = await s.execute(text("SELECT event_id, event_type, track_id, severity, description, occurred_at FROM radar_events ORDER BY occurred_at DESC LIMIT 5;"))
        rows = res.fetchall()
        for r in rows:
            d = dict(r._mapping)
            print(f"{d['event_id']} | {d['event_type']} | {d['severity']} | {d['track_id']} | {d['description'].encode('ascii', 'replace').decode()} | {d['occurred_at']}")

if __name__ == "__main__":
    asyncio.run(check())
