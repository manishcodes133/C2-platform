import asyncio
from datetime import datetime, timedelta, timezone
from collections import defaultdict, deque
import re
import threading
import time

import logging
from app import audit
from fastapi import APIRouter, Depends, HTTPException, Request, Response
import jwt
from jwt import InvalidTokenError as JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import selectinload
import uuid
from app.database import AsyncSessionLocal
from app.models import PasswordResetToken, User
from app.core.rate_limiter import limiter
from app.core.security import (
    create_access_token,
    generate_password_reset_token,
    hash_password,
    hash_reset_token,
    revoke_access_token,
    verify_password,
)
from app.core.auth_configuration import auth_settings as settings
from app.core.session_guard import user_auth_stamp, csrf_for_token
from app.core.directory_auth import authenticate_directory, directory_dn, DirectoryUnavailable
from app.core.password_recovery import deliver_reset_token, require_recovery_delivery
from app.deps import get_current_user_claims
from app.services.role_service import get_effective_permissions
from app.core.websocket_manager import manager
from app.schemas import (
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    PasswordResetConfirmRequest,
    PasswordResetRequestStart,
    RegisterRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])
LOGIN_RATE_LIMIT = "60/minute"
RESET_RATE_LIMIT = "3/15minutes"
MAX_FAILED_LOGINS_PER_USER_WINDOW = 10
FAILED_LOGIN_WINDOW_SECONDS = 60
_FAILED_LOGIN_ATTEMPTS: dict[str, deque[float]] = defaultdict(deque)
_FAILED_LOGIN_LOCK = threading.Lock()
logger = logging.getLogger("auth")


def _validate_strong_password(password: str) -> None:
    if len(password) < 12:
        raise HTTPException(status_code=400, detail="Password must be at least 12 characters")
    if not re.search(r"[A-Z]", password):
        raise HTTPException(status_code=400, detail="Password must include at least one uppercase letter")
    if not re.search(r"[a-z]", password):
        raise HTTPException(status_code=400, detail="Password must include at least one lowercase letter")
    if not re.search(r"\d", password):
        raise HTTPException(status_code=400, detail="Password must include at least one number")
    if not re.search(r"[^A-Za-z0-9]", password):
        raise HTTPException(status_code=400, detail="Password must include at least one special character")


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


async def _build_login_response(user: User, db: AsyncSession, *, auth_method: str = 'password') -> LoginResponse:
    if user.role is None or user.role_id is None:
        raise HTTPException(status_code=403, detail="User role misconfigured")

    if user.is_mobile_user:
        if not user.imei_number:
            raise HTTPException(status_code=403, detail="Mobile user missing IMEI number")
        # if not re.match(r"^\d{15}$", user.imei_number):
        #     raise HTTPException(status_code=403, detail="Invalid IMEI number format")

        # if not re.match(r"^\d{15}$", user.imei_number):
        #             raise HTTPException(status_code=403, detail="Invalid IMEI number format")

        

    permission_rows = await get_effective_permissions(user.role_id, db) if user.role_id else []
    permissions = [f"{row['resource']}:{row['action']}" for row in permission_rows]
    token = create_access_token(
        {"sub": str(user.id), "role": user.role.name, "permissions": permissions, "auth_stamp": user_auth_stamp(user),
         "auth_method": auth_method},
        expires_minutes=(min(settings.SSO_SESSION_MAX_MINUTES, settings.ACCESS_TOKEN_EXPIRE_MINUTES)
                         if auth_method in ('entra', 'windows') else
                         min(settings.LDAP_SESSION_MAX_MINUTES, settings.ACCESS_TOKEN_EXPIRE_MINUTES)
                         if directory_dn(user, settings) is not None else None),
    )

    return LoginResponse(
        id=user.id,
        username=user.username,
        role=user.role.name,
        token=token,
        permissions=permissions,
        ip_address=user.ip_address,
        port_number=user.port_number
    )


def _set_access_cookie(response: Response, token: str) -> None:
    response.set_cookie("csrf_token", csrf_for_token(token), httponly=False, secure=settings.ACCESS_TOKEN_COOKIE_SECURE, samesite="strict", path="/", max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60)
    response.set_cookie(
        key=settings.ACCESS_TOKEN_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.ACCESS_TOKEN_COOKIE_SECURE,
        samesite=settings.ACCESS_TOKEN_COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )


def _clear_access_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.ACCESS_TOKEN_COOKIE_NAME, path="/")
    response.delete_cookie(key="csrf_token", path="/")


def _extract_request_token(request: Request) -> str | None:
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get(settings.ACCESS_TOKEN_COOKIE_NAME)
    return cookie_token.strip() if cookie_token else None


def _prune_attempts(entries: deque[float], now_ts: float) -> None:
    while entries and now_ts - entries[0] > FAILED_LOGIN_WINDOW_SECONDS:
        entries.popleft()


def _assert_login_not_locked(username: str) -> None:
    key = username.strip().lower()
    if not key:
        return

    now_ts = time.time()
    with _FAILED_LOGIN_LOCK:
        attempts = _FAILED_LOGIN_ATTEMPTS[key]
        _prune_attempts(attempts, now_ts)
        if len(attempts) >= MAX_FAILED_LOGINS_PER_USER_WINDOW:
            retry_after = int(max(1, FAILED_LOGIN_WINDOW_SECONDS - (now_ts - attempts[0])))
            raise HTTPException(status_code=429, detail=f"Too many failed login attempts. Retry in {retry_after}s")


def _record_login_failure(username: str) -> None:
    key = username.strip().lower()
    if not key:
        return

    now_ts = time.time()
    with _FAILED_LOGIN_LOCK:
        attempts = _FAILED_LOGIN_ATTEMPTS[key]
        _prune_attempts(attempts, now_ts)
        attempts.append(now_ts)


def _clear_login_failures(username: str) -> None:
    key = username.strip().lower()
    if not key:
        return
    with _FAILED_LOGIN_LOCK:
        _FAILED_LOGIN_ATTEMPTS.pop(key, None)


def _audit_login_failed(username: str, user, reason: str, status_code: int) -> None:
    """Record a failed login. Only the attempted username — never the password."""
    audit.log_auth(
        "auth.login_failed",
        user_id=user.id if user is not None else None,
        username=(username or "")[:255],
        success=False,
        status_code=status_code,
        details={"reason": reason, "attempted_username": (username or "")[:255]},
    )


@router.post("/login")
@limiter.limit(LOGIN_RATE_LIMIT)
async def login(request: Request, response: Response, data: LoginRequest, db: AsyncSession = Depends(get_db)):
    t0 = time.perf_counter()
    username_clean = (data.username or "").strip()
    try:
        _assert_login_not_locked(username_clean)
    except HTTPException as exc:
        _audit_login_failed(username_clean, None, "locked", exc.status_code)
        raise

    logger.info("[AUTH] Login attempt received for username: %s", username_clean)

    result = await db.execute(
        select(User)
        .options(selectinload(User.role))
        .where(
            or_(
                func.lower(User.username) == username_clean.lower(),
                func.lower(User.email) == username_clean.lower(),
            )
        )
    )
    user = result.scalar_one_or_none()

    if user is None or not user.is_active:
        _record_login_failure(username_clean)
        _audit_login_failed(username_clean, user, "unknown_user" if user is None else "inactive", 401)
        duration_ms = (time.perf_counter() - t0) * 1000
        logger.warning("[AUTH_TIMING] username=%s auth_duration_ms=%.2f status=FAILED reason=USER_INACTIVE_OR_NOT_FOUND", username_clean, duration_ms)
        raise HTTPException(status_code=401, detail="User is inactive or does not exist")

    if directory_dn(user, settings) is not None:
        try:
            password_valid = await authenticate_directory(user, data.password, settings)
        except DirectoryUnavailable:
            raise HTTPException(status_code=503, detail="Directory authentication unavailable") from None
    else:
        password_valid = verify_password(data.password, user.hashed_password)
    if not password_valid:
        _record_login_failure(username_clean)
        _audit_login_failed(username_clean, user, "invalid_credentials", 401)
        duration_ms = (time.perf_counter() - t0) * 1000
        logger.warning("[AUTH_TIMING] username=%s auth_duration_ms=%.2f status=FAILED reason=INVALID_CREDENTIALS", username_clean, duration_ms)
        raise HTTPException(status_code=401, detail="Invalid credentials")

    _clear_login_failures(username_clean)

    if user.is_mobile_user:
        if user.imei_number != data.imei_number:
            _record_login_failure(username_clean)
            _audit_login_failed(username_clean, user, "imei_mismatch", 401)
            duration_ms = (time.perf_counter() - t0) * 1000
            logger.warning("[AUTH_TIMING] username=%s auth_duration_ms=%.2f status=FAILED reason=INVALID_IMEI", username_clean, duration_ms)
            raise HTTPException(status_code=401, detail="Invalid IMEI number for mobile user")

    try:
        login_response = await _build_login_response(user, db)
    except HTTPException as exc:
        _audit_login_failed(username_clean, user, "role_misconfigured", exc.status_code)
        raise
    if login_response.token:
        _set_access_cookie(response, login_response.token)
    audit.log_auth(
        "auth.login",
        user_id=user.id,
        username=user.username,
        role=login_response.role,
        status_code=200,
        details={"method": "mobile" if user.is_mobile_user else "password"},
    )
    duration_ms = (time.perf_counter() - t0) * 1000
    logger.info("[AUTH_TIMING] username=%s auth_duration_ms=%.2f status=SUCCESS role=%s", username_clean, duration_ms, login_response.role)
    return login_response


@router.get("/me")
async def get_current_session(
    claims: dict = Depends(get_current_user_claims),
    db: AsyncSession = Depends(get_db),
):
    try:
        user_id = uuid.UUID(str(claims.get("sub")))
    except (ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token subject")

    result = await db.execute(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id)
    )
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Active user required")

    session_response = await _build_login_response(user, db)
    session_response.token = None
    return session_response


@router.post("/logout")
async def logout(request: Request, response: Response):
    token = _extract_request_token(request)
    if token:
        token_jti: str | None = None
        try:
            payload = jwt.decode(
                token,
                settings.SECRET_KEY,
                algorithms=[settings.ALGORITHM],
                options={"verify_exp": False},
            )
            audit.log_auth(
                "auth.logout",
                user_id=payload.get("sub"),
                role=payload.get("role"),
                status_code=200,
            )
            raw_jti = payload.get("jti")
            token_jti = str(raw_jti) if raw_jti else None
            revoke_access_token(token)
        except RuntimeError:
            raise HTTPException(503, "Session revocation service unavailable")
        except JWTError:
            # Invalid/expired tokens are effectively unusable and can be ignored here.
            pass

        if token_jti:
            try:
                await asyncio.wait_for(manager.disconnect_by_jti(token_jti), timeout=2.0)
            except Exception:
                # Logout should remain responsive even if websocket teardown stalls.
                pass

    _clear_access_cookie(response)
    return {"message": "Logged out successfully"}


@router.post("/change-password")
async def change_password(
    payload: ChangePasswordRequest,
    claims: dict = Depends(get_current_user_claims),
    db: AsyncSession = Depends(get_db),
):
    try:
        user_id = uuid.UUID(str(claims.get("sub")))
    except (ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token subject")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Active user required")

    if directory_dn(user, settings) is not None:
        raise HTTPException(status_code=400, detail="Change your password through your organization directory")

    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="New password must be different from current password")

    _validate_strong_password(payload.new_password)

    user.hashed_password = hash_password(payload.new_password)
    await db.commit()

    return {"message": "Password changed successfully"}


@router.post("/password-reset/request")
@limiter.limit(RESET_RATE_LIMIT)
async def request_password_reset(
    request: Request,
    payload: PasswordResetRequestStart,
    db: AsyncSession = Depends(get_db),
):
    require_recovery_delivery()
    identifier = payload.identifier.strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Identifier is required")

    result = await db.execute(
        select(User).where(
            (User.username == identifier) | (User.email == identifier),
            User.is_active.is_(True),
        )
    )
    user = result.scalar_one_or_none()

    raw_token: str | None = None
    if user is not None and directory_dn(user, settings) is None:
        now = datetime.now(timezone.utc)
        await db.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .values(used_at=now)
        )

        raw_token = generate_password_reset_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_reset_token(raw_token),
                expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_TOKEN_TTL_MINUTES),
            )
        )
        await db.commit()

    # Record the request (who asked, never the token). The response stays generic.
    audit.log_auth(
        "auth.password_reset_request",
        user_id=user.id if user is not None else None,
        username=(user.username if user is not None else identifier)[:255],
        status_code=200,
        details={"user_found": user is not None},
    )

    if raw_token:
        await deliver_reset_token(user.email, raw_token)
    return {"message": "If the account exists, recovery instructions have been sent."}


@router.post("/password-reset/confirm")
@limiter.limit(RESET_RATE_LIMIT)
async def confirm_password_reset(
    request: Request,
    payload: PasswordResetConfirmRequest,
    db: AsyncSession = Depends(get_db),
):
    try:
        _validate_strong_password(payload.new_password)
    except HTTPException as exc:
        audit.log_auth("auth.password_reset_confirm", success=False, status_code=exc.status_code, details={"reason": "weak_password"})
        raise

    token_hash = hash_reset_token(payload.token)
    result = await db.execute(
        select(PasswordResetToken)
        .options(selectinload(PasswordResetToken.user))
        .where(PasswordResetToken.token_hash == token_hash).with_for_update()
    )
    reset_token = result.scalar_one_or_none()

    now = datetime.now(timezone.utc)
    if (
        reset_token is None
        or reset_token.used_at is not None
        or reset_token.expires_at <= now
        or reset_token.user is None
        or not reset_token.user.is_active
        or directory_dn(reset_token.user, settings) is not None
    ):
        # Never record the token itself; the user is known only if the token matched a row.
        audit.log_auth(
            "auth.password_reset_confirm",
            user_id=reset_token.user_id if reset_token is not None else None,
            username=reset_token.user.username if reset_token is not None and reset_token.user is not None else None,
            success=False,
            status_code=400,
            details={"reason": "invalid_or_expired_token"},
        )
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")

    if verify_password(payload.new_password, reset_token.user.hashed_password):
        audit.log_auth(
            "auth.password_reset_confirm",
            user_id=reset_token.user.id,
            username=reset_token.user.username,
            success=False,
            status_code=400,
            details={"reason": "same_password"},
        )
        raise HTTPException(status_code=400, detail="New password must be different from current password")

    reset_token.user.hashed_password = hash_password(payload.new_password)
    reset_token.used_at = now
    await db.commit()

    audit.log_auth(
        "auth.password_reset_confirm",
        user_id=reset_token.user.id,
        username=reset_token.user.username,
        status_code=200,
    )

    return {"message": "Password reset successfully"}


@router.post("/register")
@limiter.limit(RESET_RATE_LIMIT)
async def register_user(
    request: Request,
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    _validate_strong_password(payload.password)

    # Check if the username already exists
    result = await db.execute(select(User).where(User.username == payload.username))
    existing_user = result.scalar_one_or_none()
    if existing_user:
        raise HTTPException(status_code=400, detail="Username already exists")

    # Create a new user
    new_user = User(
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        is_active=False,
        created_at=datetime.now(timezone.utc),
        ip_address=payload.ip_address,
        port_number=payload.port_number,    
        imei_number=payload.imei_number,
        is_mobile_user=True if payload.imei_number else False,
        # updated_at=datetime.now(timezone.utc),
    )
    db.add(new_user)
    await db.commit()

    # Public self-registration has no session user; record it as an auth event
    # for the new (inactive) account.
    audit.log_auth(
        "auth.register",
        user_id=new_user.id,
        username=payload.username[:255],
        status_code=200,
        details={"method": "self_registration"},
    )
    return {"message": "User registered successfully"}
