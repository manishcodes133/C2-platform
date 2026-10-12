import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.deps import require_admin_role
from app.schemas import UserCreate, UserRead, UserUpdate
from app.models import User
from app.core.auth_configuration import auth_settings as settings
from app.services.user_directory_service import user_read
from app.services.user_service import create_user, update_user, delete_user

router = APIRouter(prefix="/users", tags=["users"])


@router.post("", response_model=UserRead)
@router.post("/", response_model=UserRead, include_in_schema=False)
async def create(data: UserCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    return user_read(await create_user(data, db))


# @router.get("/", response_model=list[UserRead])
# async def list_users(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
#     result = await db.execute(select(User))
#     return [user_read(user) for user in result.scalars().all()]

@router.get("", response_model=list[UserRead])
@router.get("/", response_model=list[UserRead], include_in_schema=False)
async def list_users(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    result = await db.execute(select(User))
    return [user_read(user) for user in result.scalars().all()]


@router.get("/directory-status")
async def directory_status(_claims: dict = Depends(require_admin_role)):
    from app.core.sso_config import sso_status
    return {"enabled": settings.LDAP_ENABLED,
            "configured": bool(settings.LDAP_HOST),
            "transport": "StartTLS" if settings.LDAP_USE_STARTTLS else "LDAPS",
            "providers": sso_status(settings),
            "linked_accounts": {"entra": len(settings.ENTRA_USER_OBJECT_IDS),
                                "windows": len(settings.WINDOWS_USER_PRINCIPALS)}}


@router.put("/{user_id}", response_model=UserRead)
async def update(user_id: uuid.UUID, data: UserUpdate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    return user_read(await update_user(user_id, data, db, actor_id=_claims.get("sub")))


@router.delete("/{user_id}")
async def remove(user_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    await delete_user(user_id, db)
    return {"status": "ok"}
