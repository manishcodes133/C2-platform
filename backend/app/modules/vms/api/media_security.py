"""Scope-limited media tickets and MediaMTX HTTP authorization."""
import asyncio
import hmac
import logging
import os
import time
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
import jwt
from app.config import settings
from app.deps import get_current_user_claims
from app.core.session_guard import live_claims, allowed
from app.licensing.runtime import require_capabilities

router = APIRouter(prefix='/api/vms', tags=['media authorization'])
logger = logging.getLogger(__name__)

class TicketRequest(BaseModel):
    path: str = Field(min_length=1, max_length=256, pattern=r'^[A-Za-z0-9_./-]+$')

class MediaAuthorization(BaseModel):
    # MediaMTX sends null for control API requests, which have no media session.
    id: str | None = Field(default=None,max_length=64)
    protocol: str = Field(default='',max_length=32)
    user: str = Field(default='',max_length=256)
    password: str = Field(default='',max_length=8192)
    token: str = Field(default='',max_length=8192)
    action: str = Field(max_length=32)
    path: str = Field(default='',max_length=256)

@router.post('/media-ticket')
async def ticket(data: TicketRequest, claims=Depends(get_current_user_claims)):
    license_payload=await require_capabilities('vms')
    from app.licensing.codec import timestamp
    if not allowed(claims,'vms','read'):
        raise HTTPException(403,'Video access required')
    payload={k:claims[k] for k in ('sub','jti','auth_stamp')}
    payload.update(token_use='media',media_path=data.path,media_action='read',iat=int(time.time()),exp=min(int(claims['exp']),int(time.time())+900,int(timestamp(license_payload['expires_at']).timestamp())))
    return {'token':jwt.encode(payload,settings.SECRET_KEY,algorithm=settings.ALGORITHM),'expires_in':max(0,payload['exp']-int(time.time()))}

@router.post('/media-authorize')
async def media_authorize(data: MediaAuthorization):
    # Separate service credential permits management cleanup after license expiry.
    if data.action=='api':
        from app.modules.vms.media_credentials import media_api_secret
        secret=media_api_secret()
        if len(secret)<32:
            # Server misconfiguration, not a bad caller: say so without revealing any value.
            logger.error('MediaMTX API auth rejected: MEDIAMTX_API_SECRET is missing or shorter than 32 characters in the backend environment')
            raise HTTPException(401,'Media service authentication required')
        if data.user!='c2-api' or not hmac.compare_digest(data.password,secret):
            raise HTTPException(401,'Media service authentication required')
        return {'authorized':True}
    if data.action!='read' or data.protocol!='webrtc':
        raise HTTPException(403,'Media operation denied')
    claims=await live_claims(data.token or data.password,purpose='media')
    if claims.get('media_path')!=data.path or claims.get('media_action')!='read' or not allowed(claims,'vms','read'):
        raise HTTPException(403,'Media grant does not permit this stream')
    await require_capabilities('vms')
    from uuid import UUID
    from app.core.security import _get_redis_client
    from redis.exceptions import RedisError
    try:
        if not data.id:
            raise ValueError('Missing media session identity')
        session_id=str(UUID(data.id))
        store=_get_redis_client()
        if store is None: raise ValueError()
        # Shared across workers; absent or expired registration closes the media session.
        await asyncio.to_thread(store.setex,'media:session:'+session_id, max(1,int(claims['exp'])-int(time.time())+60),data.token or data.password)
    except (ValueError, RedisError):
        raise HTTPException(503,'Media session registry unavailable') from None
    return {'authorized':True}
