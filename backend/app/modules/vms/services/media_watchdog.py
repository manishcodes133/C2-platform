"""Recheck active WebRTC sessions across workers; stop on expiry/revocation/outage."""
import asyncio
import logging
from uuid import UUID
from app.core.session_guard import live_claims, allowed
from app.core.security import _get_redis_client
from app.licensing.runtime import require_capabilities
from .mediamtx_manager import get_mediamtx_manager

log=logging.getLogger(__name__)

async def sweep(client, store):
    valid=True
    try: await require_capabilities('vms')
    except Exception: valid=False
    sessions=[]
    page=0
    while True:
        response=await client.get('/v3/webrtc/sessions/list',params={'page':page,'itemsPerPage':100})
        response.raise_for_status()
        body=response.json(); sessions.extend(body.get('items',[]))
        page+=1
        if page>=int(body.get('pageCount',1)): break
    for session in sessions:
        identity=str(UUID(session['id']))
        try:
            if not valid or store is None: raise ValueError('Unavailable')
            token=await asyncio.to_thread(store.get,'media:session:'+identity)
            if not token: raise ValueError('Missing registration')
            claims=await live_claims(token,purpose='media')
            if claims.get('media_path')!=session['path'] or not allowed(claims,'vms','read'):
                raise ValueError('Scope denied')
        except Exception:
            result=await client.post('/v3/webrtc/sessions/kick/'+identity)
            if result.status_code!=404: result.raise_for_status()

async def run():
    manager=get_mediamtx_manager()
    if not manager.enabled: return
    while True:
        try:
            await sweep(await manager._get_client(),_get_redis_client())
        except Exception as exc:
            log.error('Media enforcement unavailable: %s',type(exc).__name__)
        await asyncio.sleep(5)
