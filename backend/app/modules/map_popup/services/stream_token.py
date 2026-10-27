"""Short-lived stream tokens for pop-up live footage.

A token is a signed JWT bound to one camera and one alert. It carries no
camera URL or credential — only ids and an expiry — so a leaked token is worth
a few minutes of one camera, nothing more. It is signed with a key derived from
``SECRET_KEY`` plus a purpose label and carries ``typ=camera_stream``, so an
access token can never be replayed as a stream token or the reverse.

Refreshing = asking for a new token again while the pop-up is open (the
endpoint re-checks that the alert is still unacknowledged and the camera is
still one of its nearest).
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from jwt import InvalidTokenError as JWTError

from app.config import settings as app_settings

from ..config import settings

TOKEN_TYPE = "camera_stream"
_ALGORITHM = "HS256"


def camera_path(camera_id: str) -> str:
    """MediaMTX path for a camera (mirrors StreamService._camera_path)."""
    return "camera_" + str(camera_id).replace("/", "_").replace("\\", "_")


def _key() -> str:
    return hashlib.sha256(f"{app_settings.SECRET_KEY}:{TOKEN_TYPE}".encode()).hexdigest()


def issue_stream_token(
    *,
    camera_id: str,
    alert_id: str,
    user_id: str,
    ttl_seconds: Optional[int] = None,
    now: Optional[datetime] = None,
) -> tuple[str, datetime]:
    now = now or datetime.now(timezone.utc)
    expires_at = now + timedelta(seconds=ttl_seconds or settings.stream_token_ttl_seconds)
    claims = {
        "typ": TOKEN_TYPE,
        "sub": str(user_id),
        "cam": str(camera_id),
        "alert": str(alert_id),
        "path": camera_path(camera_id),
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(claims, _key(), algorithm=_ALGORITHM), expires_at


def verify_stream_token(token: str) -> Optional[dict[str, Any]]:
    """Return the claims of a valid, unexpired stream token, else ``None``."""
    try:
        claims = jwt.decode(token, _key(), algorithms=[_ALGORITHM])
    except JWTError:
        return None
    if claims.get("typ") != TOKEN_TYPE or not claims.get("cam") or not claims.get("alert"):
        return None
    return claims
