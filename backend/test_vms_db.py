import asyncio
import app.main
from app.database import AsyncSessionLocal
from app.models import VMSConfiguration, VMSCamera
from sqlalchemy import select

async def main():
    async with AsyncSessionLocal() as session:
        res = await session.execute(select(VMSConfiguration))
        configs = res.scalars().all()
        for c in configs:
            print(f"Config: id={c.id}, name={c.name}, provider={c.provider}, is_default={c.is_default}, is_enabled={c.is_enabled}")
            for k, v in c.__dict__.items():
                if not k.startswith("_"):
                    print(f"   {k} = {v}")
        
        cams = await session.execute(select(VMSCamera))
        cameras = cams.scalars().all()
        print(f"Total cameras in DB: {len(cameras)}")
        for cam in cameras:
            print(f"Camera: id={cam.id}, name={cam.name}, provider={cam.provider}, provider_cam_id={cam.provider_camera_id}")

if __name__ == "__main__":
    asyncio.run(main())
