"""Capability supervision for non-HTTP integrations; no application startup on import."""
import asyncio
import logging
import inspect

from .catalog import permitted
from .codec import LicenseError
from .service import load_license

log = logging.getLogger(__name__)
_monitors = {}


async def require_capabilities(*features):
    from app.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        payload = await load_license(db)
    if not all(permitted(payload, f) for f in features):
        raise LicenseError('LICENSE_FEATURE_DENIED', 'Integration capability unavailable')
    return payload


async def supervise(name, features, start, stop, interval=5):
    """Start only while licensed; stop on expiry/revocation/outage and recover on renewal."""
    active = False
    try:
        while True:
            try:
                await require_capabilities(*features)
                if not active:
                    # Mark before start so partially started resources are cleaned up too.
                    active = True
                    result = start()
                    if inspect.isawaitable(result):
                        await result
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                if active:
                    try:
                        result = stop()
                        if inspect.isawaitable(result):
                            await result
                        active = False
                    except Exception as stop_error:
                        # Keep the monitor alive and retry cleanup on the next check.
                        log.error('Integration cleanup failed name=%s reason=%s', name, type(stop_error).__name__)
                log.warning('Licensed integration paused name=%s reason=%s', name, type(exc).__name__)
            await asyncio.sleep(interval)
    finally:
        if active:
            result = stop()
            if inspect.isawaitable(result):
                await result


async def register(name, features, start, stop):
    if name not in _monitors or _monitors[name].done():
        _monitors[name] = asyncio.create_task(supervise(name, features, start, stop), name='license:' + name)


async def register_worker(name, features, factory):
    task = None
    async def start():
        nonlocal task
        task = asyncio.create_task(factory(), name=name)
    async def stop():
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    await register(name, features, start, stop)


async def stop_all():
    tasks = list(_monitors.values())
    _monitors.clear()
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


def require_sync_capabilities(*features):
    """Per-message verification for native TCP threads, using a separate read transaction."""
    # --- development bypass ---------------------------------------------------
    try:
        from app.config import settings
        if getattr(settings, 'ENVIRONMENT', '').lower() == 'development':
            return
    except Exception:
        pass
    # -------------------------------------------------------------------------
    from app.database import sync_engine
    from sqlalchemy import text
    from .service import verify_token
    from . import revocation
    from app.config import settings
    import hashlib
    with sync_engine.connect() as db:
        row = db.execute(text('SELECT *, clock_timestamp() AS checked_at FROM installation_license WHERE id=1')).mappings().first()
        if not row:
            raise LicenseError('LICENSE_MISSING', 'No installation license')
        payload = verify_token(row['token'], now=row['checked_at'])
        from datetime import timedelta
        state=db.execute(text('SELECT last_observed_at FROM installation_license_state WHERE id=1')).first()
        if state and row['checked_at'] + timedelta(minutes=5) < state.last_observed_at:
            raise LicenseError('LICENSE_CLOCK_ROLLBACK', 'Server clock moved backwards')
        latest = db.execute(text('SELECT sequence, token_sha256 FROM installation_license_history WHERE activated_at IS NOT NULL ORDER BY sequence DESC LIMIT 1')).first()
        if not latest or latest.sequence != payload['sequence'] or latest.token_sha256 != hashlib.sha256(row['token'].encode()).hexdigest():
            raise LicenseError('LICENSE_STORAGE_INVALID', 'License history mismatch')
        notice = db.execute(text('SELECT token FROM installation_license_revocations WHERE license_id=CAST(:id AS uuid)'), {'id': payload['license_id']}).first()
        if notice:
            revocation.verify(notice.token, settings.LICENSE_PUBLIC_KEYS, settings.LICENSE_ORGANIZATION_ID, payload['machine_id'])
            raise LicenseError('LICENSE_REVOKED', 'License revoked')
        if not all(permitted(payload, f) for f in features):
            raise LicenseError('LICENSE_FEATURE_DENIED', 'Integration capability unavailable')
