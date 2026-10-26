"""Read-only deployed licensing schema/role checks; no hardware startup or repairs."""
import asyncio
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from app.config import settings
from app.licensing.readiness import check_schema, check_runtime_role

async def main():
    engine=create_async_engine(settings.DATABASE_URL)
    failed=False
    try:
        async with engine.connect() as db:
            await db.execute(text('SET TRANSACTION READ ONLY'))
            await db.execute(text("SET LOCAL statement_timeout='10s'"))
            for name,check in [('schema_triggers_counters',check_schema),('runtime_role',check_runtime_role)]:
                try:
                    await check(db)
                    print(json.dumps({'check':name,'status':'PASS'}))
                except RuntimeError as exc:
                    failed=True;print(json.dumps({'check':name,'status':'FAIL','reason':str(exc)}))
            await db.rollback()
    except Exception as exc:
        failed=True;print(json.dumps({'check':'connection','status':'FAIL','reason':type(exc).__name__}))
    finally:await engine.dispose()
    return 1 if failed else 0

if __name__=='__main__':raise SystemExit(asyncio.run(main()))
