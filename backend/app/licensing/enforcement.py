import asyncio
import json
import re
import time

from fastapi import HTTPException
from sqlalchemy import event, text
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from starlette.responses import JSONResponse
from starlette.routing import Match

from .catalog import feature_for_endpoint, permitted, SHARED_SOCKET_PATHS, shared_message_allowed
from .codec import LicenseError, timestamp
from .service import load_license, verify_token, LOCK_ID

# Exact recovery endpoints, not broad prefixes. Registration remains licensed.
RECOVERY = {'/api/vms/media-authorize', '/licensing/authorize/tracking', '/auth/login', '/auth/me', '/auth/logout', '/auth/change-password',
            '/auth/password-reset/request', '/auth/password-reset/confirm', '/auth/providers',
            '/auth/sso/entra/start', '/auth/sso/entra/callback',
            '/auth/sso/windows/start', '/auth/sso/windows/callback',
            '/licensing/stage', '/licensing/revocations/import', '/licensing/status', '/licensing/machine', '/licensing/catalog', '/licensing/validate', '/licensing/import'}
HEALTH = {'/healthz', '/readyz', '/health'}
RECOVERY.update({'/legal/agreement', '/legal/acceptance'})


def error_response(exc):
    return JSONResponse({'detail': str(exc), 'code': exc.code}, status_code=403,
                        headers={'Cache-Control': 'no-store'})


async def license_exception_handler(request, exc):
    return error_response(exc)


async def database_exception_handler(request, exc):
    # Do not expose SQL statements, parameters, connection strings or other DB errors.
    original = str(getattr(exc, 'orig', ''))
    match = re.search(r'(LICENSE_[A-Z_]+): ([^\n]+)', original)
    if match:
        return JSONResponse({'detail': match[2], 'code': match[1]}, status_code=403)
    return JSONResponse({'detail': 'Database operation failed.'}, status_code=500)


def vms_page_for_api(path):
    """Gate dedicated VMS operations after resolving the real endpoint feature.

    Camera catalogs, events and other shared APIs retain the catalog's any-page
    policy. A client-supplied navigation header can never grant access.
    """
    if re.fullmatch(r'/api/vms/bookmarks(?:/[^/]+)?', path):
        return ('/vms/bookmarks',)
    if (re.fullmatch(r'/api/vms/cameras/[^/]+/(?:recordings|playback)', path)
            or re.fullmatch(r'/api/vms/exports(?:/[^/]+)?', path)
            or path in ('/api/vms/playback-stream', '/api/vms/download')):
        return ('/vms/playback',)
    return ()


class LicenseMiddleware:
    recheck_seconds = 5
    def __init__(self, app, owner):
        self.app = app
        self.owner = owner

    def route_feature(self, scope):
        # Resolve the same endpoint the router will use, including its HTTP
        # trailing-slash redirect. Do not grant access from URL prefixes.
        partial = False
        for route in self.owner.routes:
            match, child = route.matches(scope)
            if match == Match.FULL:
                return feature_for_endpoint(child.get('endpoint', getattr(route, 'endpoint', None)),
                                            scope['path'].rstrip('/') or '/')
            partial = partial or match == Match.PARTIAL
        # A method mismatch takes precedence over slash redirects in Starlette.
        if partial or scope['type'] != 'http' or not self.owner.router.redirect_slashes or scope['path'] == '/':
            return None
        redirect_scope = dict(scope)
        redirect_scope['path'] = (scope['path'].rstrip('/') if scope['path'].endswith('/')
                                  else scope['path'] + '/')
        for route in self.owner.routes:
            match, child = route.matches(redirect_scope)
            # Several methods may be registered separately on the same path.
            # The redirected request will select FULL even after an earlier
            # PARTIAL match (for example POST /users/ before GET /users/).
            if match == Match.FULL:
                return feature_for_endpoint(child.get('endpoint', getattr(route, 'endpoint', None)),
                                            redirect_scope['path'].rstrip('/') or '/')
        return None

    async def check(self, scope):
        from app.database import AsyncSessionLocal
        path = scope['path'].rstrip('/') or '/'
        async with AsyncSessionLocal() as db:
            payload = await load_license(db)
        if path == '/auth/register':
            feature = 'users'
        else:
            feature = self.route_feature(scope)
        if not feature or not permitted(payload, feature):
            raise LicenseError('LICENSE_FEATURE_DENIED', 'This feature or its pages are not included in the license.')
        if feature == 'vms':
            required = vms_page_for_api(path)
            if required and not set(required).intersection(payload['pages']):
                raise LicenseError('LICENSE_PAGE_DENIED', 'This VMS page is not included in the license.')
        return payload

    async def __call__(self, scope, receive, send):
        if scope['type'] not in ('http', 'websocket'):
            return await self.app(scope, receive, send)
        path = scope['path'].rstrip('/') or '/'
        # Database administration currently does not require a license grant.
        if scope['type'] == 'http' and scope.get('method') in ('GET', 'HEAD') and path in {'/docs', '/openapi.json'}:
            # AccessGate authenticates these exact documentation routes as ADMIN.
            return await self.app(scope, receive, send)
        # AccessGate, CSRF checks, and require_admin_role still protect these APIs.
        database_admin = (path, scope.get('method')) in {
            ('/database-configuration', 'GET'), ('/database-configuration', 'PUT'),
            ('/database-configuration/test', 'POST'), ('/database-configuration/backup', 'POST'),
            ('/database-configuration/restore', 'POST'),
            ('/database-configuration/restart', 'POST'),
        }
        if scope['type'] == 'http' and (database_admin or path in RECOVERY or path in HEALTH or scope['method'] == 'OPTIONS'):
            return await self.app(scope, receive, send)
        try:
            payload = await self.check(scope)
        except LicenseError as exc:
            if scope['type'] == 'http':
                return await error_response(exc)(scope, receive, send)
            return await send({'type': 'websocket.close', 'code': 4403, 'reason': exc.code})
        except SQLAlchemyError:
            if scope['type'] == 'http':
                return await JSONResponse({'detail': 'License verification unavailable.', 'code': 'LICENSE_UNAVAILABLE'}, status_code=503)(scope, receive, send)
            return await send({'type': 'websocket.close', 'code': 1013, 'reason': 'License verification unavailable'})
        if scope['type'] == 'http':
            checked_at = time.monotonic()
            started = False
            async def checked_send(message):
                nonlocal checked_at, started
                if message['type'] == 'http.response.body' and time.monotonic() - checked_at >= self.recheck_seconds:
                    await self.check(scope)
                    checked_at = time.monotonic()
                if message['type'] == 'http.response.start':
                    started = True
                await send(message)
            try:
                return await self.app(scope, receive, checked_send)
            except (LicenseError, SQLAlchemyError):
                if started:
                    return await send({'type': 'http.response.body', 'body': b'', 'more_body': False})
                return await JSONResponse({'detail': 'License no longer permits access.', 'code': 'LICENSE_UNAVAILABLE'}, status_code=403)(scope, receive, send)

        # Recheck idle sockets as well as active ones; expiry/key removal/import
        # affects already-connected clients within five seconds.
        async def watch():
            nonlocal payload
            while True:
                await asyncio.sleep(self.recheck_seconds)
                payload = await self.check(scope)

        async def licensed_send(message):
            if path in SHARED_SOCKET_PATHS and message['type'] == 'websocket.send':
                try:
                    body = json.loads(message.get('text') or message.get('bytes') or b'')
                except (ValueError, UnicodeError):
                    return
                if not shared_message_allowed(payload, body):
                    return
            await send(message)

        application = asyncio.create_task(self.app(scope, receive, licensed_send))
        watcher = asyncio.create_task(watch())
        try:
            done, _ = await asyncio.wait({application, watcher}, return_when=asyncio.FIRST_COMPLETED)
            if watcher in done:
                try:
                    watcher.result()
                except (LicenseError, SQLAlchemyError):
                    application.cancel()
                    await asyncio.gather(application, return_exceptions=True)
                    await send({'type': 'websocket.close', 'code': 4403, 'reason': 'License no longer permits access'})
                else:
                    watcher.result()
            else:
                await application
        finally:
            watcher.cancel()
            application.cancel()
            await asyncio.gather(application, watcher, return_exceptions=True)


def register_insert_verification(engine):
    """Verify signed state for both ORM and raw worker INSERTs before SQL quotas.

    The database trigger is the authoritative concurrent counter, including bulk
    INSERTs and ON CONFLICT. The event supplies cryptographic verification for
    application connections without importing operational services.
    """
    # --- development bypass: skip advisory lock + license check on INSERT -----
    try:
        from app.config import settings
        if getattr(settings, 'ENVIRONMENT', '').lower() == 'development':
            return
    except Exception:
        pass
    # -------------------------------------------------------------------------
    @event.listens_for(engine, 'before_cursor_execute')
    def check_insert(conn, cursor, statement, parameters, context, executemany):
        if not re.match(r'\s*INSERT\s+INTO\s+(?:"?public"?\.)?"?(assets|users)"?(?:\s|\()', statement, re.I):
            return
        conn.execute(text('SELECT pg_advisory_xact_lock(:id)'), {'id': LOCK_ID})
        row = conn.execute(text('SELECT *, clock_timestamp() AS checked_at FROM installation_license WHERE id=1')).mappings().first()
        if row is None:
            raise LicenseError('LICENSE_MISSING', 'Import a license before creating assets or users.')
        payload = verify_token(row['token'], now=row['checked_at'])
        latest = conn.execute(text('SELECT sequence, token_sha256 FROM installation_license_history WHERE activated_at IS NOT NULL ORDER BY sequence DESC LIMIT 1')).mappings().first()
        import hashlib
        if not latest or latest['sequence'] != payload['sequence'] or latest['token_sha256'] != hashlib.sha256(row['token'].encode()).hexdigest():
            raise LicenseError('LICENSE_STORAGE_INVALID', 'Active license history mismatch')
        if conn.execute(text('SELECT 1 FROM installation_license_revocations WHERE license_id=CAST(:id AS uuid)'), {'id': payload['license_id']}).first():
            raise LicenseError('LICENSE_REVOKED', 'License revoked')
        state = conn.execute(text('SELECT last_observed_at FROM installation_license_state WHERE id=1')).first()
        from datetime import timedelta
        if state and row['checked_at'] + timedelta(minutes=5) < state.last_observed_at:
            raise LicenseError('LICENSE_CLOCK_ROLLBACK', 'Server clock moved backwards')

        if any(row[k] != payload[k] for k in ('sequence', 'max_assets', 'max_users')) or any(
            row[k] != timestamp(payload[k]) for k in ('starts_at', 'expires_at')):
            raise LicenseError('LICENSE_STORAGE_INVALID', 'Stored license metadata does not match its signature.')


async def require_feature(feature, db):
    """Reusable guard for future internal services or non-HTTP entry points."""
    payload = await load_license(db)
    if not permitted(payload, feature):
        raise LicenseError('LICENSE_FEATURE_DENIED', 'Feature is not licensed.')
    return payload
