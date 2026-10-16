from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_admin_role
from app.schemas import PermissionCreate, PermissionRead
from app.services.role_service import create_permission, list_permissions

router = APIRouter(prefix="/permissions", tags=["permissions"])


@router.post("", response_model=PermissionRead)
@router.post("/", response_model=PermissionRead, include_in_schema=False)
async def create(payload: PermissionCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
	return await create_permission(payload.resource, payload.action, payload.scope, db)


@router.get("", response_model=list[PermissionRead])
@router.get("/", response_model=list[PermissionRead], include_in_schema=False)
async def list_all(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
	return await list_permissions(db)

@router.get('/catalog')
async def catalog(_claims: dict = Depends(require_admin_role)):
    from app.core.permission_catalog import permission_catalog
    return permission_catalog()


@router.post('/sync-catalog')
async def sync_catalog(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    from sqlalchemy.dialects.postgresql import insert
    from app.models import Permission
    from app.core.permission_catalog import permission_catalog
    result = await db.execute(insert(Permission).values(permission_catalog()).on_conflict_do_nothing(
        index_elements=['resource', 'action']).returning(Permission.id))
    added = len(result.scalars().all())
    await db.commit()
    return {'added': added}
