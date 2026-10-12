"""Live identity checks shared by HTTP, WebSockets and service introspection."""
import hashlib
import hmac
import time
from app.core.directory_auth import directory_session_key
from uuid import UUID

from fastapi import HTTPException
from jwt import InvalidTokenError as JWTError
from sqlalchemy import select

from app.core.auth_configuration import auth_settings as settings
from app.core.security import decode_access_token


def password_stamp(password_hash):
    return hmac.new(settings.SECRET_KEY.encode(),
                    ('session-password-v1:' + password_hash).encode(), hashlib.sha256).hexdigest()


def user_auth_stamp(user):
    key = directory_session_key(user, settings)
    from app.core.sso import sso_session_key
    sso_key = sso_session_key(user, settings)
    if sso_key is not None:
        return password_stamp('sso-v1:' + sso_key + ':' + (key or '') + ':' + (user.hashed_password or ''))
    if key is None:
        return password_stamp(user.hashed_password or '')
    return password_stamp('directory-v1:' + key + ':' + (user.hashed_password or ''))


def validate_directory_session(user, claims):
    if directory_session_key(user, settings) is None:
        return
    if not settings.LDAP_ENABLED:
        raise HTTPException(401, 'Directory authentication unavailable')
    issued = claims.get('iat')
    if (not isinstance(issued, (int, float)) or issued > time.time() + 30
            or time.time() - issued >= settings.LDAP_SESSION_MAX_MINUTES * 60):
        raise HTTPException(401, 'Directory session expired; sign in again')


def csrf_for_token(token):
    return hmac.new(settings.SECRET_KEY.encode(),
                    ('session-csrf-v1:' + token).encode(), hashlib.sha256).hexdigest()


async def live_claims(token, purpose="session"):
    from app.database import AsyncSessionLocal
    from app.models import User, Role
    from app.services.role_service import get_effective_permissions
    try:
        claims = decode_access_token(token)
        if claims.get("token_use", "session") != purpose:
            raise JWTError("Wrong token purpose")
        identity = UUID(str(claims['sub']))
    except (JWTError, KeyError, TypeError, ValueError):
        raise HTTPException(401, 'Invalid or expired session')
    async with AsyncSessionLocal() as db:
        row = (await db.execute(select(User, Role.name).join(Role, User.role_id == Role.id)
                                .where(User.id == identity))).first()
        if not row or not row[0].is_active:
            raise HTTPException(401, 'Active user required')
        user, role = row
        if not hmac.compare_digest(str(claims.get('auth_stamp', '')), user_auth_stamp(user)):
            raise HTTPException(401, 'Session changed; sign in again')
        from app.core.sso import validate_sso_session
        if not validate_sso_session(user, claims, settings):
            validate_directory_session(user, claims)
        permissions = await get_effective_permissions(user.role_id, db)
    return {**claims, 'role': role.upper(),
            'permissions': [f"{p['resource']}:{p['action']}" for p in permissions]}


def allowed(claims, resource, action):
    grants = set(claims.get('permissions', []))
    return claims['role'] == 'ADMIN' or bool(grants & {
        f'{resource}:{action}', f'{resource}:*', f'*:{action}', '*:*'})
