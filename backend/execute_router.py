import asyncio
import json
from app.core.database import async_session_maker
from app.modules.pids.services.map_config import MapConfigService

async def main():
    async with async_session_maker() as session:
        service = MapConfigService(session)
        summary = await service.get_summary()
        
        with open("trace.json", "w") as f:
            f.write(summary.model_dump_json(indent=2))

if __name__ == "__main__":
    asyncio.run(main())
