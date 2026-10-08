import asyncio
import app.main
from app.database import AsyncSessionLocal
from app.modules.vms.services.vms_service import VMSService
from datetime import datetime, timedelta, timezone

def _milestone_timestamp(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    value = value.astimezone(timezone.utc)
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")

async def main():
    async with AsyncSessionLocal() as session:
        service = VMSService(session)
        provider = await service.get_active_provider()
        client = provider._client
        
        bm_id = "7e81e36b-fdba-438e-a093-2da9f7ec8f05"
        cam_guid = "1478693d-2b3f-430e-b9a4-2e1c9fb4aad7"
        now = datetime.now(timezone.utc)
        begin = now - timedelta(seconds=20)
        end = now + timedelta(seconds=20)
        
        patch_payload = {
            "header": "Updated Bookmark Title",
            "description": "Updated description",
            "timeBegin": _milestone_timestamp(begin),
            "timeEnd": _milestone_timestamp(end),
            "timeTriggered": _milestone_timestamp(now),
            "devicePath": {"type": "cameras", "id": cam_guid},
        }
        
        print(f"Testing PATCH /api/rest/v1/bookmarks/{bm_id}...")
        try:
            patch_resp = await client.patch(f"/api/rest/v1/bookmarks/{bm_id}", json=patch_payload)
            print("PATCH SUCCESS! Response:", patch_resp)
        except Exception as e:
            print("PATCH FAILED:", e)
            
        print(f"Testing DELETE /api/rest/v1/bookmarks/{bm_id}...")
        try:
            del_resp = await client.delete(f"/api/rest/v1/bookmarks/{bm_id}")
            print("DELETE SUCCESS! Response:", del_resp)
        except Exception as e:
            print("DELETE FAILED:", e)

if __name__ == "__main__":
    asyncio.run(main())
