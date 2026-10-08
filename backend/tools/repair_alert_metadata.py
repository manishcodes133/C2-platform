"""Add missing alert metadata columns; preserve existing rows and validate before commit."""
import asyncio
import contextlib
import io
from sqlalchemy import text
with contextlib.redirect_stdout(io.StringIO()):
    from app.database import AsyncSessionLocal
    import app.modules.vms.models
    import app.modules.pids.models
    import app.modules.access_control.models
    import app.modules.flood_light.models
    from app.services.alert_service import list_alerts
    from app.schemas import AlertRead

STATEMENTS = [
    "ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ",
    "ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ",
    "ALTER TABLE public.alerts ALTER COLUMN last_seen SET DEFAULT now()",
    "ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION",
    "ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS occurrence_count INTEGER",
    "ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS other JSONB",
]
async def main():
    async with AsyncSessionLocal() as db:
        async with db.begin():
            await db.execute(text("SET LOCAL lock_timeout = '5s'"))
            await db.execute(text("SET LOCAL statement_timeout = '60s'"))
            for statement in STATEMENTS:
                await db.execute(text(statement))
            rows = await list_alerts(db)
            for row in rows:
                AlertRead.model_validate(row)
        print(f'Alert schema repair committed; {len(rows)} alert responses validated.')
if __name__ == '__main__':
    asyncio.run(main())

