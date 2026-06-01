import asyncio
import asyncpg

async def main():
    try:
        conn = await asyncpg.connect(host='127.0.0.1', port=5432, user='c2user', password='postgres', database='c2db')
        print('PG OK', await conn.fetchval('select 1'))
        await conn.close()
    except Exception as exc:
        print('PG ERR', type(exc).__name__, exc)

asyncio.run(main())
