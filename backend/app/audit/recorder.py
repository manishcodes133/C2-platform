"""Public audit API for domain code, plus entry construction.

    from app import audit
    audit.log("rule.update", "rule", rule_id, {"changes": {...}})   # inside a request
    audit.log_system("alert.create", "alert", alert_id, {...})      # rule engine / background
    audit.log_auth("auth.login", user_id=..., username=..., role=...)

Everything here is best-effort: no function raises, none blocks. ``log`` inside
an authenticated request only *annotates* it — the middleware writes the row
once the final status code is known, so ``success`` and ``status_code`` are
accurate and one request never yields a duplicate automatic entry.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from . import writer
from .context import AuditContext, current
from .redaction import sanitize_details

logger = logging.getLogger(__name__)

SYSTEM_RULE_ENGINE = "rule_engine"


def _s(value: Any, limit: int) -> Optional[str]:
    if value is None:
        return None
    return str(value)[:limit]


def build_entry(
    *,
    action: str,
    resource_type: Optional[str] = None,
    resource_id: Any = None,
    details: Any = None,
    actor_type: str = "user",
    user_id: Any = None,
    username: Optional[str] = None,
    role: Optional[str] = None,
    success: bool = True,
    status_code: Optional[int] = None,
    ctx: Optional[AuditContext] = None,
) -> dict[str, Any]:
    uid: Optional[uuid.UUID] = None
    if user_id is not None:
        try:
            uid = user_id if isinstance(user_id, uuid.UUID) else uuid.UUID(str(user_id))
        except (ValueError, TypeError):
            uid = None
    return {
        "timestamp": datetime.now(timezone.utc),
        "user_id": uid,
        "username": _s(username, 255),
        "role": _s(role, 64),
        "actor_type": actor_type,
        "action": action[:255],
        "resource_type": _s(resource_type, 64),
        "resource_id": _s(resource_id, 128),
        "http_method": ctx.method[:10] if ctx else None,
        "path": ctx.path[:512] if ctx else None,
        "status_code": status_code,
        "success": bool(success),
        "ip_address": ctx.ip if ctx else None,
        "user_agent": _s(ctx.user_agent, 512) if ctx else None,
        "request_id": ctx.request_id if ctx else None,
        "details": sanitize_details(action, details),
    }


def log(
    action: str,
    resource_type: Optional[str] = None,
    resource_id: Any = None,
    details: Optional[dict[str, Any]] = None,
    *,
    success: Optional[bool] = None,
) -> None:
    """Record a user action. Inside a request this annotates the request (the
    actor is the authenticated session user, resolved by the middleware); with
    no request context it is written as a system action."""
    try:
        ctx = current()
        if ctx is not None:
            ctx.annotations.append(
                {
                    "action": action,
                    "resource_type": resource_type,
                    "resource_id": resource_id,
                    "details": details,
                    "success": success,
                }
            )
            return
        log_system(action, resource_type, resource_id, details, username="system")
    except Exception:
        logger.exception("audit.log_failed action=%s", action)


def suppress() -> None:
    """Skip the automatic entry for the current request (an explicit
    ``audit.log`` call still records). Used to throttle repetitive views."""
    ctx = current()
    if ctx is not None:
        ctx.suppressed = True


def in_request() -> bool:
    """True while handling an HTTP request the audit middleware is tracking."""
    return current() is not None


def log_system(
    action: str,
    resource_type: Optional[str] = None,
    resource_id: Any = None,
    details: Optional[dict[str, Any]] = None,
    *,
    username: str = SYSTEM_RULE_ENGINE,
    success: bool = True,
) -> None:
    """Record an action taken by the platform itself (never attributed to a person)."""
    try:
        writer.enqueue(
            build_entry(
                action=action,
                resource_type=resource_type,
                resource_id=resource_id,
                details=details,
                actor_type="system",
                username=username,
                success=success,
            )
        )
    except Exception:
        logger.exception("audit.log_system_failed action=%s", action)


def log_auth(
    action: str,
    *,
    user_id: Any = None,
    username: Optional[str] = None,
    role: Optional[str] = None,
    success: bool = True,
    status_code: Optional[int] = None,
    details: Optional[dict[str, Any]] = None,
) -> None:
    """Record an authentication event (login, failed login, logout, token
    problem) using the current request's client info. Never pass a password."""
    try:
        writer.enqueue(
            build_entry(
                action=action,
                resource_type="session",
                details=details,
                user_id=user_id,
                username=username,
                role=role,
                success=success,
                status_code=status_code,
                ctx=current(),
            )
        )
    except Exception:
        logger.exception("audit.log_auth_failed action=%s", action)
