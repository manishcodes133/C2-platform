from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Asset, ElectricFenceProfile
from app.services.electric_fence_path_service import try_link_pending_fence_path

def _normalize_integrity_error(error: IntegrityError) -> ValueError:
    detail = str(getattr(error, "orig", error)).lower()
    if "asset_id" in detail:
        return ValueError("Electric fence profile already exists for asset")
    return ValueError("Electric fence profile violates database constraints")


async def create_electric_fence_profile(data, db: AsyncSession):
    asset = await db.get(Asset, data.asset_id)
    if asset is None:
        raise ValueError("Asset not found")

    existing = await db.execute(
        select(ElectricFenceProfile).where(ElectricFenceProfile.asset_id == data.asset_id)
    )
    if existing.scalar_one_or_none() is not None:
        raise ValueError("Electric fence profile already exists for asset")

    profile = ElectricFenceProfile(**data.model_dump())
    db.add(profile)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise _normalize_integrity_error(exc) from exc
    await db.refresh(profile)

    try:
        await try_link_pending_fence_path(asset, db)
    except Exception as exc:
        import traceback
        print(f"[electric_fence] try_link_pending_fence_path FAILED: {exc}")
        traceback.print_exc()
        
    return profile


async def list_electric_fence_profiles(db: AsyncSession):
    rows = await db.execute(
        select(ElectricFenceProfile).order_by(ElectricFenceProfile.created_at.desc())
    )
    return rows.scalars().all()


async def get_electric_fence_profile(profile_id, db: AsyncSession):
    return await db.get(ElectricFenceProfile, profile_id)


async def update_electric_fence_profile(profile_id, data, db: AsyncSession):
    row = await db.get(ElectricFenceProfile, profile_id)
    if row is None:
        return None

    updates = data.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(row, key, value)

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise _normalize_integrity_error(exc) from exc
    await db.refresh(row)
    return row


async def delete_electric_fence_profile(profile_id, db: AsyncSession):
    row = await db.get(ElectricFenceProfile, profile_id)
    if row is None:
        return False
    await db.delete(row)
    await db.commit()
    return True