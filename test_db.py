import asyncio
import os
import sys

sys.path.append(os.path.abspath("E:/Documents/c2-platform/backend"))
from app.database import AsyncSessionLocal
from sqlalchemy import select, func
from app.modules.pids.models.alarm import PIDSAlarm

async def main():
    async with AsyncSessionLocal() as db:
        stmt_sensor = select(func.count()).select_from(PIDSAlarm).where(PIDSAlarm.category == "SENSOR")
        stmt_diag = select(func.count()).select_from(PIDSAlarm).where(PIDSAlarm.category == "DIAGNOSTIC")
        sensor_count = (await db.execute(stmt_sensor)).scalar_one()
        diag_count = (await db.execute(stmt_diag)).scalar_one()
        
        output = [f"SENSOR: {sensor_count}", f"DIAG: {diag_count}"]
        
        stmt_sensor_rows = select(PIDSAlarm).where(PIDSAlarm.category == "SENSOR").limit(10)
        sensor_rows = (await db.execute(stmt_sensor_rows)).scalars().all()
        for r in sensor_rows:
            output.append(f"Sensor Alarm {r.id}: status={r.status}, type={r.alarm_type}, severity={r.severity}, device_id={r.device_id}")
            
        with open("E:/Documents/c2-platform/scratch_output.txt", "w") as f:
            f.write("\n".join(output))

if __name__ == "__main__":
    asyncio.run(main())
