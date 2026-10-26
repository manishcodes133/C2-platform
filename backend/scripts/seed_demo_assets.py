"""Add three inactive map-demo assets for each type in the admin catalog."""
import asyncio
import json
import uuid
from sqlalchemy import select, insert
from geoalchemy2.elements import WKTElement
from app.database import AsyncSessionLocal
from app.models import Asset
from app.schemas import AssetCreate

TYPES = ['RADAR', 'C2_NODE', 'DIRECTION_FINDER', 'JAMMER', 'ELECTRIC_FENCE',
         'VEHICLE', 'SIGNAL_ANALYZER', 'VMS', 'PIDS_NODE', 'CAMERA',
         'SAND_BOX', 'LIGHT', 'ACCESS_CONTROL']


async def main():
    table = Asset.__table__
    counts = {kind: 0 for kind in TYPES}
    async with AsyncSessionLocal() as db:
        async with db.begin():
            for index, kind in enumerate(TYPES):
                for number in range(1, 4):
                    name = f'Demo {kind.replace("_", " ").title()} {number:02d}'
                    identity = uuid.uuid5(uuid.NAMESPACE_URL, f'c2-demo-assets-v1/{kind}/{number}')
                    exists = await db.execute(select(table.c.id).where(table.c.id == identity))
                    if exists.first():
                        continue
                    data = AssetCreate(name=name, type=kind, status='INACTIVE',
                        latitude=28.58 + (index // 4) * .04 + number * .004,
                        longitude=77.14 + (index % 4) * .04 + number * .004,
                        height_m=10, range_m=1000, bearing_deg=number * 90, fov_deg=90,
                        ip_address=f'192.0.2.{number}' if kind == 'SIGNAL_ANALYZER' else None,
                        port=5000 if kind == 'SIGNAL_ANALYZER' else None)
                    values = data.model_dump(exclude={'latitude', 'longitude'})
                    await db.execute(insert(table).values(id=identity, **values,
                        location=WKTElement(f'POINT({data.longitude} {data.latitude})', srid=4326)))
                    counts[kind] += 1
        expected = [uuid.uuid5(uuid.NAMESPACE_URL, f'c2-demo-assets-v1/{kind}/{n}') for kind in TYPES for n in range(1, 4)]
        rows = (await db.execute(select(table.c.type, table.c.status).where(table.c.id.in_(expected)))).all()
        assert len(rows) == 39 and all(row.status == 'INACTIVE' for row in rows)
        print(json.dumps({'created_by_type': counts, 'created': sum(counts.values()), 'verified_demo_assets': len(rows)}))


if __name__ == '__main__':
    asyncio.run(main())
