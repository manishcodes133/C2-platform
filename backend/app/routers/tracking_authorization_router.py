"""Per-operation TrackFit introspection: current identity and tracking rights."""
from fastapi import APIRouter, Depends, HTTPException

from app.core.session_guard import allowed
from app.deps import get_current_user_claims

router = APIRouter(tags=['tracking authorization'])

# Legacy path kept so already-deployed TrackFit instances (C2_AUTHORIZATION_URL)
# keep working; new deployments use /auth/authorize/tracking.
PATH = '/auth/authorize/tracking'
LEGACY_PATH = '/licensing/authorize/tracking'


@router.post(PATH)
@router.post(LEGACY_PATH, include_in_schema=False)
async def authorize_tracking(claims=Depends(get_current_user_claims)):
    if not allowed(claims, 'tracking', 'write'):
        raise HTTPException(403, 'Tracking authorization required')
    return {'sub': claims['sub'], 'authorized': True}
