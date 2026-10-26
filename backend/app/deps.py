import logging
import uuid
from typing import Any

from fastapi import Cookie, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError as JWTError

from app.config import settings
from app.core.security import decode_access_token
from app.database import AsyncSessionLocal
from app.models import User
from app.services.role_service import get_effective_permissions
from sqlalchemy import select

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user_claims(
	request: Request,
	credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
	cookie_token: str | None = Cookie(default=None, alias=settings.ACCESS_TOKEN_COOKIE_NAME),
) -> dict[str, Any]:
	cached = getattr(request.state, "live_claims", None)
	if cached is not None:
		return cached
	token = credentials.credentials if credentials else cookie_token
	if not token:
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Authentication required",
		)
	try:
		from app.core.session_guard import live_claims
		payload = await live_claims(token)
	except JWTError:
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid token",
		)

	user_id = payload.get("sub")
	role = payload.get("role")
	if not user_id or not role:
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid token payload",
		)
	return payload


async def require_admin_role(
	request: Request,
	claims: dict[str, Any] = Depends(get_current_user_claims),
) -> dict[str, Any]:
	role = str(claims.get("role", "")).upper()
	if role != "ADMIN":
		logger.warning(
			"authz.denied path=%s method=%s user=%s role=%s reason=admin_only",
			request.url.path,
			request.method,
			claims.get("sub"),
			role or "<empty>",
		)
		raise HTTPException(
			status_code=status.HTTP_403_FORBIDDEN,
			detail=f"Forbidden: admin role required (current role: {role or 'unknown'})",
		)
	return claims


def require_permission(resource: str, action: str):
	async def permission_checker(
		request: Request,
		claims: dict[str, Any] = Depends(get_current_user_claims),
	) -> dict[str, Any]:
		user_id_raw = claims.get("sub")
		try:
			user_id = uuid.UUID(str(user_id_raw))
		except (ValueError, TypeError):
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid token subject",
			)

		async with AsyncSessionLocal() as session:
			user = (
				await session.execute(select(User.id, User.role_id).where(User.id == user_id, User.is_active.is_(True)))
			).one_or_none()

			if user is None:
				raise HTTPException(
					status_code=status.HTTP_401_UNAUTHORIZED,
					detail="User not found",
				)

			role_id = user.role_id
			if role_id is None:
				logger.warning(
					"authz.denied path=%s method=%s user=%s reason=no_role_assigned required=%s:%s",
					request.url.path, request.method, str(user_id), resource, action,
				)
				raise HTTPException(
					status_code=status.HTTP_403_FORBIDDEN,
					detail=f"Forbidden: no role assigned; requires {resource}:{action}",
				)

			effective_permissions = await get_effective_permissions(role_id, session)
			permission_set = {(p["resource"], p["action"]) for p in effective_permissions}

			is_allowed = (
				(resource, action) in permission_set
				or (resource, "*") in permission_set
				or ("*", action) in permission_set
				or ("*", "*") in permission_set
			)

			if not is_allowed:
				logger.warning(
					"authz.denied path=%s method=%s user=%s required=%s:%s granted=%d reason=missing_permission",
					request.url.path,
					request.method,
					str(user_id),
					resource,
					action,
					len(permission_set),
				)
				raise HTTPException(
					status_code=status.HTTP_403_FORBIDDEN,
					detail=f"Forbidden: missing permission {resource}:{action}",
				)

		return claims

	return permission_checker


def session_user_id(claims: dict[str, Any]) -> uuid.UUID:
	"""The authenticated session's user id (the JWT subject). Endpoints that
	record an actor use this instead of any user id supplied in the request."""
	try:
		return uuid.UUID(str(claims["sub"]))
	except (KeyError, ValueError, TypeError):
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid token subject",
		)
