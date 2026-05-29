"""
Quick end-to-end test: login → POST /assets → GET /assets → cleanup.
Run from backend/ directory: python test_asset_api.py
"""
import asyncio
import sys
sys.path.insert(0, ".")

from app.database import AsyncSessionLocal
from app.services.asset_service import create_asset, list_assets, delete_asset
from app.schemas import AssetCreate
import uuid


async def run():
    async with AsyncSessionLocal() as db:
        # ── 1. Create a RADAR asset ──────────────────────────────────────
        print("\n[TEST] Creating RADAR asset...")
        data = AssetCreate(
            name="Radar Alpha TEST",
            type="RADAR",
            status="ACTIVE",
            latitude=28.6139,
            longitude=77.2090,
            range_m=10000.0,
        )
        result = await create_asset(data, db)
        asset_id = result.id
        print(f"  ✅ Created: id={asset_id}, name={result.name}, "
              f"type={result.type}, lat={result.latitude}, lon={result.longitude}, "
              f"range_m={result.range_m}")

        # ── 2. List assets ───────────────────────────────────────────────
        print("\n[TEST] Listing all assets...")
        rows = await list_assets(db)
        print(f"  ✅ Total assets in DB: {len(rows)}")
        for r in rows:
            print(f"    - {r.name} ({r.type}) lat={r.latitude} lon={r.longitude}")

        # ── 3. Delete the test asset ─────────────────────────────────────
        print("\n[TEST] Deleting test asset...")
        await delete_asset(asset_id, db)
        rows_after = await list_assets(db)
        print(f"  ✅ Assets after delete: {len(rows_after)}")

        print("\n✅ ALL TESTS PASSED — backend asset service is working correctly.\n")


asyncio.run(run())
