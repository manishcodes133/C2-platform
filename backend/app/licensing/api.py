import asyncio
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.database import get_db
from app.deps import get_current_user_claims
from app.models import User, Role

from .codec import LicenseError, MAX_TOKEN_BYTES, timestamp
from datetime import datetime, timezone
from starlette.responses import JSONResponse
from .catalog import FEATURES, PAGE_FEATURES
from .service import load_license, import_license, verify_token
from .machine import current_machine_id


router = APIRouter(prefix="/licensing", tags=["licensing"])


class LicenseImport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(
        min_length=1,
        max_length=MAX_TOKEN_BYTES,
    )


async def live_user(
    claims=Depends(get_current_user_claims),
    db=Depends(get_db),
):
    try:
        user_id = UUID(str(claims["sub"]))
    except (KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Invalid user identity",
        )

    row = (
        await db.execute(
            select(
                User.id,
                User.is_active,
                Role.name,
            )
            .join(
                Role,
                User.role_id == Role.id,
            )
            .where(
                User.id == user_id,
            )
        )
    ).first()

    if row is None or not row.is_active:
        raise HTTPException(
            status_code=401,
            detail="Active user required",
        )

    return {
        "id": str(row.id),
        "role": row.name.upper(),
    }


async def license_admin(
    user=Depends(live_user),
):
    if user["role"] != "ADMIN":
        raise HTTPException(
            status_code=403,
            detail="Administrator role required",
        )

    return user


def _normalize_origin(value: str | None) -> str | None:
    """
    Normalize an HTTP/HTTPS origin.

    Returns:
        scheme://host[:port]

    Returns None for malformed/non-HTTP origins.
    """
    if not value:
        return None

    try:
        parsed = urlparse(value.strip())

        if parsed.scheme not in {"http", "https"}:
            return None

        if not parsed.hostname:
            return None

        # An Origin should not contain credentials.
        if parsed.username or parsed.password:
            return None

        host = parsed.hostname.lower()

        # IPv6 hostnames need brackets when reconstructed.
        if ":" in host and not host.startswith("["):
            host = f"[{host}]"

        if parsed.port is not None:
            netloc = f"{host}:{parsed.port}"
        else:
            netloc = host

        return f"{parsed.scheme.lower()}://{netloc}"

    except (TypeError, ValueError):
        return None


def _origin_allowed_for_license_import(request: Request) -> bool:
    origin = request.headers.get("origin")
    if origin:
        return origin in set(settings.BACKEND_CORS_ORIGINS)
    return request.headers.get("authorization", "").lower().startswith("bearer ")


@router.get("/status")
async def status(
    user=Depends(live_user),
    db=Depends(get_db),
):
    try:
        payload = await load_license(db)
        pending = (await db.execute(text("SELECT sequence, staged_at, activation_error FROM installation_license_pending WHERE id=1"))).mappings().first()

        usage = dict(
            (
                await db.execute(
                    text(
                        """
                        SELECT resource, used
                        FROM installation_license_usage
                        """
                    )
                )
            ).all()
        )

        return {
            "valid": True,
            "server_time": datetime.now(timezone.utc).isoformat(),
            "pending": dict(pending) if pending else None,
            "license": payload,
            "usage": usage,
        }

    except LicenseError as exc:
        return {
            "valid": False,
            "code": exc.code,
            "message": str(exc),
        }

    except SQLAlchemyError:
        return JSONResponse({'valid': False, 'code': 'LICENSE_UNAVAILABLE',
                             'detail': 'License storage unavailable; verify migrations and connectivity.'}, 503)



@router.get("/machine")
async def machine(user=Depends(license_admin)):
    return {"machine_id": await asyncio.to_thread(current_machine_id, settings), "binding": "hardware-uuid-sha256-v1"}


@router.get("/catalog")
async def catalog(
    user=Depends(license_admin),
):
    return {
        "features": FEATURES,
        "pages": PAGE_FEATURES,
    }


@router.post("/validate")
async def validate(
    data: LicenseImport,
    user=Depends(license_admin),
):
    payload = await asyncio.to_thread(verify_token, data.token, check_time=False)
    now = datetime.now(timezone.utc)
    if now >= timestamp(payload['expires_at']):
        raise LicenseError('LICENSE_EXPIRED', 'License has expired')
    return {'valid': now >= timestamp(payload['starts_at']), 'signature_valid': True,
            'stageable': now < timestamp(payload['starts_at']), 'license': payload}



@router.post("/import")
async def install(
    data: LicenseImport,
    request: Request,
    user=Depends(license_admin),
    db=Depends(get_db),
):
    """
    Install a cryptographically signed Intelli license.

    Authentication and ADMIN authorization are handled by dependencies.

    Browser-origin validation protects the sensitive license-import
    operation while allowing Intelli deployments to be accessed using
    different IP addresses or hostnames.
    """

    if not _origin_allowed_for_license_import(request):
        raise HTTPException(
            status_code=403,
            detail="Origin is not allowed for license import",
        )

    payload = await import_license(
        db,
        data.token,
        user["id"],
    )

    return {
        "valid": True,
        "license": payload,
    }

@router.post('/stage')
async def stage(data: LicenseImport, request: Request, user=Depends(license_admin), db=Depends(get_db)):
    if not _origin_allowed_for_license_import(request):
        raise HTTPException(403, 'Origin is not allowed for license staging')
    payload = await import_license(db, data.token, user['id'], stage=True)
    return {'accepted': True, 'license': payload}


@router.post('/revocations/import')
async def revoke_installation(data: LicenseImport, request: Request, user=Depends(license_admin), db=Depends(get_db)):
    if not _origin_allowed_for_license_import(request):
        raise HTTPException(403, 'Origin is not allowed for revocation import')
    from .lifecycle import import_revocation
    payload = await import_revocation(db, data.token, user['id'])
    return {'accepted': True, 'license_id': payload['license_id']}


@router.post('/authorize/tracking')
async def authorize_tracking(claims=Depends(get_current_user_claims), db=Depends(get_db)):
    """Per-operation TrackFit introspection: current identity, rights and signed license."""
    from app.core.session_guard import allowed
    from .catalog import permitted
    payload = await load_license(db)
    if not allowed(claims, 'tracking', 'write') or not permitted(payload, 'tracking'):
        raise HTTPException(403, 'Tracking authorization required')
    return {'sub': claims['sub'], 'authorized': True}
