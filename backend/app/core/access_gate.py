"""Default-deny identity/permission boundary for every registered HTTP/socket route.

Licensing is an additional, independent boundary. No operational imports at import time.
"""
import asyncio
import hmac
import re
from http.cookies import SimpleCookie

from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.routing import Match

from app.config import settings
from app.core.session_guard import live_claims, allowed, csrf_for_token
from app.licensing.catalog import feature_for_endpoint

PUBLIC = {('/api/vms/media-authorize', 'POST'), ('/health', 'GET'), ('/healthz', 'GET'), ('/readyz', 'GET'),
          ('/auth/login', 'POST'), ('/auth/password-reset/request', 'POST'),
          ('/auth/password-reset/confirm', 'POST'), ('/auth/providers', 'GET'),
          ('/auth/sso/entra/start', 'GET'), ('/auth/sso/entra/callback', 'GET'),
          ('/auth/sso/windows/start', 'GET'), ('/auth/sso/windows/callback', 'GET')}
PUBLIC.add(('/legal/agreement', 'GET'))
USER_RECOVERY = {'/auth/me', '/auth/logout', '/auth/change-password', '/licensing/status'}
AGREEMENT_ENDPOINTS = {('/legal/acceptance', 'GET'), ('/legal/acceptance', 'POST')}


def credentials(scope):
    headers = Headers(scope=scope)
    bearer = headers.get('authorization', '')
    if bearer.lower().startswith('bearer '):
        return bearer[7:].strip(), False
    cookie = SimpleCookie()
    try:
        cookie.load(headers.get('cookie', ''))
        value = cookie.get(settings.ACCESS_TOKEN_COOKIE_NAME)
        return value.value if value else '', True
    except Exception:
        return '', True


def check_browser(scope, token, cookie_auth):
    headers = Headers(scope=scope)
    origin = headers.get('origin')
    trusted = set(settings.BACKEND_CORS_ORIGINS)
    if origin and origin not in trusted:
        raise HTTPException(403, 'Untrusted browser origin')
    unsafe = scope['type'] == 'http' and scope['method'] not in ('GET', 'HEAD', 'OPTIONS')
    if cookie_auth and (unsafe or scope['type'] == 'websocket') and not origin:
        raise HTTPException(403, 'Browser origin required')
    if cookie_auth and unsafe and not hmac.compare_digest(
            headers.get('x-csrf-token', ''), csrf_for_token(token)):
        raise HTTPException(403, 'Invalid CSRF token')


class AccessGate:
    recheck_seconds = 5

    def __init__(self, app, owner):
        self.app, self.owner = app, owner

    async def check(self, scope):
        token, cookie_auth = credentials(scope)
        if not token:
            raise HTTPException(401, 'Authentication required')
        check_browser(scope, token, cookie_auth)
        claims = await live_claims(token)
        scope.setdefault('state', {})['live_claims'] = claims
        path = scope['path'].rstrip('/') or '/'
        if scope['type'] == 'http' and scope.get('method') in ('GET', 'HEAD') and path in {'/docs', '/openapi.json'}:
            if claims['role'] != 'ADMIN':
                raise HTTPException(403, 'Administrator role required')
            return
        if scope['type'] == 'http' and (path, scope.get('method')) in AGREEMENT_ENDPOINTS:
            return
        if path not in USER_RECOVERY:
            from app.core.software_agreement import require_acceptance
            await require_acceptance(claims['sub'])
        if path in USER_RECOVERY or path == '/licensing/authorize/tracking':
            return
        if path.startswith('/licensing/') or path == '/auth/register':
            if claims['role'] != 'ADMIN':
                raise HTTPException(403, 'Administrator role required')
            return
        from app.licensing.enforcement import LicenseMiddleware
        feature = LicenseMiddleware(self.app, self.owner).route_feature(scope)
        # Query bodies use POST, but search only reads operational data.
        read_query = (scope['type'] == 'http' and scope.get('method') == 'POST'
                      and path == '/api/intelli-search/chat' and feature == 'intelli_search')
        read_query = read_query or (scope['type'] == 'http' and scope.get('method') == 'POST'
                                   and feature == 'vms' and bool(re.fullmatch(
                                       r'/api/vms/cameras/[A-Za-z0-9-]+/stream/webrtc', path)))
        action = 'read' if read_query or path == '/api/vms/media-ticket' or scope['type'] == 'websocket' or scope.get('method') in ('GET', 'HEAD') else 'write'
        if not feature or not allowed(claims, feature, action):
            raise HTTPException(403, 'Operation permission required')

    async def __call__(self, scope, receive, send):
        if scope['type'] not in ('http', 'websocket'):
            return await self.app(scope, receive, send)
        path = scope['path'].rstrip('/') or '/'
        if scope['type'] == 'http' and (scope['method'] == 'OPTIONS' or (path, scope['method']) in PUBLIC):
            # Login/recovery also reject cross-origin browser calls, without requiring a session.
            origin = Headers(scope=scope).get('origin')
            if origin and origin not in set(settings.BACKEND_CORS_ORIGINS):
                return await JSONResponse({'detail': 'Untrusted browser origin'}, 403)(scope, receive, send)
            return await self.app(scope, receive, send)
        try:
            await self.check(scope)
        except (HTTPException, SQLAlchemyError) as exc:
            code = exc.status_code if isinstance(exc, HTTPException) else 503
            if scope['type'] == 'websocket':
                return await send({'type': 'websocket.close', 'code': 4401 if code == 401 else 4403})
            return await JSONResponse({'detail': exc.detail if isinstance(exc, HTTPException) else 'Identity service unavailable'},
                                      code, headers={'Cache-Control': 'no-store'})(scope, receive, send)
        if scope['type'] == 'http':
            return await self.app(scope, receive, send)

        async def watch():
            while True:
                await asyncio.sleep(self.recheck_seconds)
                await self.check(scope)
        application = asyncio.create_task(self.app(scope, receive, send))
        watcher = asyncio.create_task(watch())
        try:
            done, _ = await asyncio.wait({application, watcher}, return_when=asyncio.FIRST_COMPLETED)
            if watcher in done:
                try:
                    watcher.result()
                except (HTTPException, SQLAlchemyError):
                    application.cancel()
                    await asyncio.gather(application, return_exceptions=True)
                    await send({'type': 'websocket.close', 'code': 4403, 'reason': 'Session no longer authorized'})
            else:
                await application
        finally:
            application.cancel(); watcher.cancel()
            await asyncio.gather(application, watcher, return_exceptions=True)
