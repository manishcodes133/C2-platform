from app import audit
from app.audit import summary
from app.models import Role
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_admin_role
from app.schemas import RoleRead, RoleCreate, RoleUpdate, RolePermissionAssign, RoleInheritanceCreate
from app.services.role_service import (
    list_roles as list_roles_service,
    create_role as create_role_service,
    update_role as update_role_service,
    delete_role as delete_role_service,
    assign_permission_to_role,
    add_role_inheritance,
    get_effective_permissions,
    grant_decodio_read_to_operator,
    remove_permission_from_role
)

router = APIRouter(prefix="/roles", tags=["roles"])

ROLE_AUDIT_FIELDS = ("name", "level")


@router.get("", response_model=list[RoleRead])
@router.get("/", response_model=list[RoleRead], include_in_schema=False)
async def list_roles(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    return await list_roles_service(db)


@router.post("", response_model=RoleRead)
@router.post("/", response_model=RoleRead, include_in_schema=False)
async def create_role(payload: RoleCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    created = await create_role_service(payload.name, payload.level, db)
    audit.log("role.create", "role", getattr(created, "id", None), {"name": payload.name, "level": payload.level})
    return created


@router.put("/{role_id}", response_model=RoleRead)
async def update_role(role_id: int, payload: RoleUpdate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    before = await summary.snapshot(db, Role, role_id, ROLE_AUDIT_FIELDS)
    updated = await update_role_service(role_id, payload.name, payload.level, db)
    changes = summary.diff(before, updated, ROLE_AUDIT_FIELDS)
    audit.log("role.update", "role", role_id, {"changed_fields": sorted(changes), "changes": changes})
    return updated


@router.delete("/{role_id}")
async def remove_role(role_id: int, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    before = await summary.snapshot(db, Role, role_id, ROLE_AUDIT_FIELDS)
    await delete_role_service(role_id, db)
    audit.log("role.delete", "role", role_id, before)
    return {"status": "ok"}


@router.post("/{role_id}/permissions")
async def add_permission(role_id: int, payload: RolePermissionAssign, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    await assign_permission_to_role(role_id, payload.permission_id, db)
    audit.log("role.permission_grant", "role", role_id, {"permission_id": payload.permission_id})
    return {"status": "ok"}


@router.post("/inheritance")
async def create_inheritance(payload: RoleInheritanceCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    await add_role_inheritance(payload.parent_role_id, payload.child_role_id, db)
    audit.log(
        "role.inheritance_add",
        "role",
        payload.parent_role_id,
        {"parent_role_id": payload.parent_role_id, "child_role_id": payload.child_role_id},
    )
    return {"status": "ok"}


@router.get("/{role_id}/effective-permissions")
async def effective_permissions(role_id: int, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    return await get_effective_permissions(role_id, db)


@router.post("/workflows/decodio-read-operator")
async def grant_decodio_read_operator_workflow(
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(require_admin_role),
):
    # The service folds the workflow detail into this request's single audit row.
    return await grant_decodio_read_to_operator(db, actor_user_id=claims.get("sub"))

@router.delete("/{role_id}/permissions/{permission_id}")
async def remove_permission(
    role_id: int,
    permission_id: int,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_admin_role)
):
    await remove_permission_from_role(role_id, permission_id, db)
    audit.log("role.permission_revoke", "role", role_id, {"permission_id": permission_id})
    return {"status": "ok"}

@router.get('/{role_id}/direct-permissions')
async def direct_permissions(role_id: int, db: AsyncSession = Depends(get_db),
                             _claims: dict = Depends(require_admin_role)):
    from sqlalchemy import select
    from app.models import role_permissions
    result = await db.execute(select(role_permissions.c.permission_id).where(role_permissions.c.role_id == role_id))
    return list(result.scalars().all())
