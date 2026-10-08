"""Live identity checks shared by HTTP, WebSockets and service introspection."""
import hashlib
import hmac
from uuid import UUID

from fastapi import HTTPException
from jose import JWTError
from sqlalchemy import select

from app.config import settings
from app.core.security import decode_access_token


def password_stamp(password_hash):
    return hmac.new(settings.SECRET_KEY.encode(),
                    ('session-password-v1:' + password_hash).encode(), hashlib.sha256).hexdigest()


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
        if not hmac.compare_digest(str(claims.get('auth_stamp', '')), password_stamp(user.hashed_password or '')):
            raise HTTPException(401, 'Session changed; sign in again')
        permissions = await get_effective_permissions(user.role_id, db)
    return {**claims, 'role': role.upper(),
            'permissions': [f"{p['resource']}:{p['action']}" for p in permissions]}


def allowed(claims, resource, action):
    grants = set(claims.get('permissions', []))
    return claims['role'] == 'ADMIN' or bool(grants & {
        f'{resource}:{action}', f'{resource}:*', f'*:{action}', '*:*'})
