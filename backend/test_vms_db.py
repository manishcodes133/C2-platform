import asyncio
import app.main
from app.database import AsyncSessionLocal
from app.models import VMSConfiguration, VMSCamera
from sqlalchemy import select

async def main():
    async with AsyncSessionLocal() as session:
        from app.models import VMSCamera, VMSConfiguration
        from sqlalchemy import select
        res = await session.execute(select(VMSConfiguration))
        configs = res.scalars().all()
        for c in configs:
            print(f"Config: id={c.id}, name={c.name}, provider={c.provider}")
        
        cams = await session.execute(select(VMSCamera))
        cameras = cams.scalars().all()
        print(f"Total cameras in DB: {len(cameras)}")
        for cam in cameras:
            print(f"Camera: id={cam.id}, name={cam.name}, provider={cam.provider}, provider_cam_id={cam.provider_camera_id}, selected={cam.is_selected}, status={cam.status}, stream_url={cam.stream_url}")

if __name__ == "__main__":
    asyncio.run(main())
