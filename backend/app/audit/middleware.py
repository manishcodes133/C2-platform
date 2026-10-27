"""ASGI middleware that records authenticated, state-changing requests.

Pure ASGI (no body is ever read, so nothing is buffered or logged from the
request), wrapped in try/except everywhere: an audit problem can never fail or
slow the request. The user comes from the session token's claims — never from
the request body or query.

What is recorded (after the response, with its real status code):
  * authenticated POST/PUT/PATCH/DELETE (any status, so denied attempts show as
    success=false), except excluded paths;
  * authenticated GETs matching AUDIT_LOG_INCLUDE_GET_PATHS;
  * anything the domain code annotated with ``audit.log(...)``;
  * a presented-but-invalid/expired/revoked token that caused a 401
    (``auth.token_invalid``, rate limited per client).
Unauthenticated 401s are not recorded; login/logout are recorded explicitly.
"""

from __future__ import annotations

import fnmatch
import logging
import time
from typing import Any, Optional

import jwt
from jwt import InvalidTokenError as JWTError
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import settings as app_settings

from . import recorder
from .actions import resolve_route
from .config import settings
from .context import AuditContext, client_ip, new_request_id, reset_current, set_current

logger = logging.getLogger(__name__)

_STATE_CHANGING = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_token_problem_seen: dict[str, float] = {}


def _matches(patterns: list[str], *candidates: str) -> bool:
    return any(fnmatch.fnmatchcase(c, p) for p in patterns for c in candidates if c)


def _extract_token(headers: dict[str, str], cookies: str) -> Optional[str]:
    auth = headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        if token:
            return token
    if cookies:
        name = app_settings.ACCESS_TOKEN_COOKIE_NAME
        for part in cookies.split(";"):
            key, _, value = part.strip().partition("=")
            if key == name and value:
                return value
    return None


def _claims_from_token(token: Optional[str]) -> Optional[dict[str, Any]]:
    """Signature + expiry check only (the request's own auth dependency already
    ran the revocation check); None if it cannot identify a user."""
    if not token:
        return None
    try:
        claims = jwt.decode(token, app_settings.SECRET_KEY, algorithms=[app_settings.ALGORITHM])
    except JWTError:
        return None
    return claims if claims.get("sub") else None


def _token_problem_allowed(key: str) -> bool:
    now = time.monotonic()
    last = _token_problem_seen.get(key)
    if last is not None and now - last < settings.token_problem_window_seconds:
        return False
    if len(_token_problem_seen) > 1000:
        for k in [k for k, t in _token_problem_seen.items() if now - t >= settings.token_problem_window_seconds]:
            _token_problem_seen.pop(k, None)
    _token_problem_seen[key] = now
    return True


class AuditMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not settings.enabled:
            await self.app(scope, receive, send)
            return

        try:
            headers: dict[str, str] = {}
            for raw_key, raw_value in scope.get("headers", []):
                key, value = raw_key.decode("latin-1").lower(), raw_value.decode("latin-1")
                # Repeated header lines are one comma-joined list (RFC 9110), so a
                # forged extra X-Forwarded-For line cannot replace the proxy's own.
                headers[key] = f"{headers[key]}, {value}" if key in headers else value
            ctx = AuditContext(
                request_id=new_request_id(headers),
                ip=client_ip(scope, headers),
                user_agent=headers.get("user-agent"),
                method=scope.get("method", "GET").upper(),
                path=scope.get("path", ""),
                token=_extract_token(headers, headers.get("cookie", "")),
            )
            ctx_token = set_current(ctx)
        except Exception:
            logger.exception("audit.middleware_setup_failed")
            await self.app(scope, receive, send)
            return

        status: dict[str, Optional[int]] = {"code": None}

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
                try:
                    message.setdefault("headers", [])
                    message["headers"] = list(message["headers"]) + [(b"x-request-id", ctx.request_id.encode())]
                except Exception:
                    pass
            await send(message)

        failed = False
        try:
            await self.app(scope, receive, send_wrapper)
        except BaseException:
            failed = True
            raise
        finally:
            try:
                self._finalize(scope, ctx, 500 if failed and status["code"] is None else status["code"])
            except Exception:
                logger.exception("audit.middleware_finalize_failed")
            reset_current(ctx_token)

    # ── decision + entry construction ───────────────────────────────────────

    def _finalize(self, scope: Scope, ctx: AuditContext, status_code: Optional[int]) -> None:
        route = scope.get("route")
        template = getattr(route, "path", None) or ctx.path
        excluded = _matches(settings.exclude_patterns, template, ctx.path)

        if status_code == 401 and ctx.token and not excluded:
            self._maybe_log_token_problem(ctx)
            return

        claims = _claims_from_token(ctx.token)
        if claims is None or excluded and not ctx.annotations:
            return
        if ctx.suppressed and not ctx.annotations:
            return

        recordable = bool(ctx.annotations) or (
            not excluded
            and (
                ctx.method in _STATE_CHANGING
                or (ctx.method == "GET" and _matches(settings.include_get_patterns, template, ctx.path))
            )
        )
        if not recordable:
            return

        success_default = status_code is not None and status_code < 400
        actor = dict(
            user_id=claims.get("sub"),
            role=claims.get("role"),
            actor_type="user",
            status_code=status_code,
            ctx=ctx,
        )

        if ctx.annotations:
            for note in ctx.annotations:
                recorder.writer.enqueue(
                    recorder.build_entry(
                        action=note["action"],
                        resource_type=note.get("resource_type"),
                        resource_id=note.get("resource_id"),
                        details=note.get("details"),
                        success=note["success"] if note.get("success") is not None else success_default,
                        **actor,
                    )
                )
            return

        action, resource_type, id_param = resolve_route(ctx.method, template)
        path_params = scope.get("path_params") or {}
        resource_id = path_params.get(id_param) if id_param else None
        recorder.writer.enqueue(
            recorder.build_entry(
                action=action,
                resource_type=resource_type,
                resource_id=resource_id,
                details={"path_params": dict(path_params)} if path_params else None,
                success=success_default,
                **actor,
            )
        )

    def _maybe_log_token_problem(self, ctx: AuditContext) -> None:
        """A 401 with a credential attached: record it if the credential itself
        is bad (bad signature, expired, revoked), not for other 401 causes."""
        from app.core.security import decode_access_token

        reason = None
        try:
            decode_access_token(ctx.token)
        except JWTError as exc:
            reason = str(exc) or "invalid"
        except Exception:
            return
        if reason is None:
            return
        if not _token_problem_allowed(f"{ctx.ip}:{reason}"):
            return
        recorder.log_auth(
            "auth.token_invalid",
            success=False,
            status_code=401,
            details={"reason": reason, "path": ctx.path},
        )
