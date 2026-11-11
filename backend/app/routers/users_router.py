from app import audit
from app.audit import summary
import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.deps import get_current_user_claims, require_admin_role
from app.schemas import UserCreate, UserRead, UserUpdate
from app.models import User
from app.core.auth_configuration import auth_settings as settings
from app.services.user_directory_service import user_read
from app.services.user_service import create_user, update_user, delete_user

router = APIRouter(prefix="/users", tags=["users"])

# The only user columns the audit log may summarise (no hashed_password, ever).
USER_AUDIT_FIELDS = ("username", "email", "role_id", "is_active", "is_mobile_user", "imei_number")


@router.post("", response_model=UserRead)
@router.post("/", response_model=UserRead, include_in_schema=False)
async def create(data: UserCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    created = await create_user(data, db)
    # What was created (never the password).
    audit.log(
        "user.create",
        "user",
        created.id,
        {"username": data.username, "email": data.email, "role": data.role_id, "is_mobile_user": data.is_mobile_user},
    )
    return user_read(created)


# @router.get("/", response_model=list[UserRead])
# async def list_users(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
#     result = await db.execute(select(User))
#     return [user_read(user) for user in result.scalars().all()]

@router.get("", response_model=list[UserRead])
@router.get("/", response_model=list[UserRead], include_in_schema=False)
async def list_users(db: AsyncSession = Depends(get_db), _claims: dict = Depends(get_current_user_claims)):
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
    before = await summary.snapshot(db, User, user_id, USER_AUDIT_FIELDS)
    updated = await update_user(user_id, data, db)
    # Changed field names and old/new values, from an explicit field list: the
    # password hash and any other column can never appear here.
    changes = summary.diff(before, updated, USER_AUDIT_FIELDS)
    audit.log("user.update", "user", user_id, {"changed_fields": sorted(changes), "changes": changes})
    return updated


@router.delete("/{user_id}")
async def remove(user_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    before = await summary.snapshot(db, User, user_id, USER_AUDIT_FIELDS)
    await delete_user(user_id, db)
    audit.log("user.delete", "user", user_id, {k: before.get(k) for k in ("username", "email", "role_id") if k in before})
    return {"status": "ok"}
