"""Administrator-only configuration API. Credential content is write-only."""
import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_configuration import ConfigurationUpdate, configuration_view, save_configuration
from app.database import get_db
from app.deps import require_admin_role
from app.models import User

class SafeValidationRoute(APIRoute):
    def get_route_handler(self):
        original = super().get_route_handler()
        async def handler(request):
            try:
                return await original(request)
            except RequestValidationError:
                # Pydantic errors can echo submitted secret/file contents.
                return JSONResponse({'detail': 'Invalid configuration fields or credential size'}, status_code=422)
        return handler


router = APIRouter(prefix='/users/sign-in-configuration', tags=['users'], route_class=SafeValidationRoute)
logger = logging.getLogger(__name__)


@router.get('')
async def read_configuration(response: Response, claims: dict = Depends(require_admin_role)):
    response.headers['Cache-Control'] = 'no-store'
    return await asyncio.to_thread(configuration_view)


@router.put('')
async def update_configuration(payload: ConfigurationUpdate, response: Response,
                               db: AsyncSession = Depends(get_db), claims: dict = Depends(require_admin_role)):
    # No mapping by display name/email and no linking an unknown user.
    identities = set(payload.values.ENTRA_USER_OBJECT_IDS) | set(payload.values.WINDOWS_USER_PRINCIPALS)
    try:
        parsed = {UUID(identity) for identity in identities}
    except ValueError:
        raise HTTPException(422, 'Account links require valid C2 user IDs') from None
    if parsed:
        found = set((await db.execute(select(User.id).where(User.id.in_(parsed)))).scalars().all())
        if found != parsed:
            raise HTTPException(422, 'One or more linked C2 users no longer exist')
    result = await asyncio.to_thread(save_configuration, payload, claims['sub'])
    logger.info('Organization sign-in configuration saved by user=%s revision=%s', claims['sub'], result['revision'])
    response.headers['Cache-Control'] = 'no-store'
    return result
