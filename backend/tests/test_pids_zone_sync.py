import asyncio
import uuid
import app.main  # registers models
from app.database import ASYNC_URL
from app.models import Asset
from app.modules.pids.models import PIDSZoneUploadMeta, PIDSMapZone, PIDSMapPoint
from app.modules.pids.services.map_config import MapConfigService
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

def run_in_fresh_session(coro_fn):
    async def _runner():
        test_engine = create_async_engine(ASYNC_URL, echo=False)
        test_sessionmaker = async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)
        async with test_sessionmaker() as session:
            await coro_fn(session)
        await test_engine.dispose()
    asyncio.run(_runner())

def test_create_zone_updates_metadata_stats():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)
        asset_id = uuid.uuid4()
        asset = Asset(id=asset_id, name="Test PIDS Node A", type="PIDS_NODE", status="ACTIVE")
        session.add(asset)
        await session.flush()

        zone1 = await service.create_zone_directly(
            asset_id, 911, 28.50, 77.10, 28.51, 77.11, [(28.505, 77.105)]
        )
        
        meta_res = await session.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id == asset_id, PIDSZoneUploadMeta.is_active == True)
        )
        meta = meta_res.scalar_one()

        assert meta.total_zones == 1
        assert meta.total_paths == 2
        assert meta.total_points == 3

        await session.delete(asset)
        await session.delete(meta)
        await session.commit()

    run_in_fresh_session(_impl)

def test_delete_zone_updates_metadata_stats():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)
        asset_id = uuid.uuid4()
        asset = Asset(id=asset_id, name="Test PIDS Node B", type="PIDS_NODE", status="ACTIVE")
        session.add(asset)
        await session.flush()

        zone1 = await service.create_zone_directly(
            asset_id, 912, 28.50, 77.10, 28.51, 77.11, []
        )
        zone2 = await service.create_zone_directly(
            asset_id, 913, 28.52, 77.12, 28.53, 77.13, []
        )

        meta_res = await session.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id == asset_id, PIDSZoneUploadMeta.is_active == True)
        )
        meta = meta_res.scalar_one()
        assert meta.total_zones == 2

        await service.delete_zone(zone1.id)
        await session.refresh(meta)

        assert meta.total_zones == 1
        assert meta.total_paths == 1
        assert meta.total_points == 2

        await session.delete(asset)
        await session.delete(meta)
        await session.commit()

    run_in_fresh_session(_impl)

def test_add_delete_point_updates_metadata_stats():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)
        asset_id = uuid.uuid4()
        asset = Asset(id=asset_id, name="Test PIDS Node C", type="PIDS_NODE", status="ACTIVE")
        session.add(asset)
        await session.flush()

        zone = await service.create_zone_directly(
            asset_id, 914, 28.50, 77.10, 28.51, 77.11, []
        )
        
        meta_res = await session.execute(
            select(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id == asset_id, PIDSZoneUploadMeta.is_active == True)
        )
        meta = meta_res.scalar_one()
        assert meta.total_points == 2
        assert meta.total_paths == 1

        await service.add_zone_point(zone.id, 28.505, 77.105)
        await session.refresh(meta)
        assert meta.total_points == 3
        assert meta.total_paths == 2

        pts_res = await session.execute(
            select(PIDSMapPoint).where(PIDSMapPoint.zone_id == zone.id).order_by(PIDSMapPoint.point_number)
        )
        points = pts_res.scalars().all()
        middle_point = points[1]
        
        await service.delete_zone_point(middle_point.id)
        await session.refresh(meta)
        assert meta.total_points == 2
        assert meta.total_paths == 1

        await session.delete(asset)
        await session.delete(meta)
        await session.commit()

    run_in_fresh_session(_impl)

def test_asset_specific_precedence_over_null_meta():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)

        asset1_id = uuid.uuid4()
        asset1 = Asset(id=asset1_id, name="PIDS Node 1", type="PIDS_NODE", status="ACTIVE")
        session.add(asset1)
        await session.flush()

        await service.create_zone_directly(
            asset1_id, 915, 28.60, 77.20, 28.61, 77.21, []
        )

        null_meta = PIDSZoneUploadMeta(id=uuid.uuid4(), asset_id=None, is_active=True, status="SUCCESS", total_zones=1, total_paths=1, total_points=2)
        session.add(null_meta)
        await session.flush()
        null_zone = PIDSMapZone(id=uuid.uuid4(), meta_id=null_meta.id, zone_number=999, name="Legacy Zone")
        session.add(null_zone)
        await session.flush()

        cfg = await service.get_combined_map_config(asset_ids=[asset1_id])

        assert len(cfg.zones) == 1
        assert cfg.zones[0].asset_id == asset1_id
        assert cfg.zones[0].zone_number == 915

        await session.delete(asset1)
        await session.delete(null_meta)
        await session.commit()

    run_in_fresh_session(_impl)

def test_null_meta_fallback_when_no_asset_specific_meta():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)

        asset2_id = uuid.uuid4()
        asset2 = Asset(id=asset2_id, name="PIDS Node 2", type="PIDS_NODE", status="ACTIVE")
        session.add(asset2)
        await session.flush()

        await session.execute(
            update(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id.is_(None)).values(is_active=False)
        )

        null_meta = PIDSZoneUploadMeta(id=uuid.uuid4(), asset_id=None, is_active=True, status="SUCCESS", total_zones=1, total_paths=1, total_points=2)
        session.add(null_meta)
        await session.flush()

        null_zone = PIDSMapZone(id=uuid.uuid4(), meta_id=null_meta.id, zone_number=888, name="Fallback Zone")
        session.add(null_zone)
        await session.flush()

        cfg = await service.get_combined_map_config(asset_ids=[asset2_id])

        assert len(cfg.zones) == 1
        assert cfg.zones[0].asset_id == asset2_id
        assert cfg.zones[0].name == "Fallback Zone"

        await session.delete(asset2)
        await session.delete(null_meta)
        await session.execute(
            update(PIDSZoneUploadMeta).where(PIDSZoneUploadMeta.asset_id.is_(None)).values(is_active=True)
        )
        await session.commit()

    run_in_fresh_session(_impl)

def test_multi_pids_asset_isolation():
    async def _impl(session: AsyncSession):
        service = MapConfigService(session)

        assetA_id = uuid.uuid4()
        assetA = Asset(id=assetA_id, name="Node A", type="PIDS_NODE", status="ACTIVE")
        assetB_id = uuid.uuid4()
        assetB = Asset(id=assetB_id, name="Node B", type="PIDS_NODE", status="ACTIVE")
        session.add_all([assetA, assetB])
        await session.flush()

        await service.create_zone_directly(assetA_id, 916, 28.1, 77.1, 28.2, 77.2, [])
        await service.create_zone_directly(assetB_id, 917, 29.1, 78.1, 29.2, 78.2, [])

        cfgA = await service.get_combined_map_config(asset_ids=[assetA_id])
        assert len(cfgA.zones) == 1
        assert cfgA.zones[0].asset_id == assetA_id
        assert cfgA.zones[0].zone_number == 916

        cfgB = await service.get_combined_map_config(asset_ids=[assetB_id])
        assert len(cfgB.zones) == 1
        assert cfgB.zones[0].asset_id == assetB_id
        assert cfgB.zones[0].zone_number == 917

        cfgAll = await service.get_combined_map_config(asset_ids=[assetA_id, assetB_id])
        assert len(cfgAll.zones) == 2
        asset_ids_returned = {z.asset_id for z in cfgAll.zones}
        assert asset_ids_returned == {assetA_id, assetB_id}

        await session.delete(assetA)
        await session.delete(assetB)
        await session.commit()

    run_in_fresh_session(_impl)
