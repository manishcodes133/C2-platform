"""Per-request audit context (set by the middleware, read by ``audit.log``)."""

from __future__ import annotations

import ipaddress
import re
import uuid
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Optional

from .config import settings

_REQUEST_ID_OK = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


@dataclass
class AuditContext:
    request_id: str
    ip: Optional[str]
    user_agent: Optional[str]
    method: str
    path: str
    token: Optional[str] = None  # raw credential, only used to identify the user; never stored
    # Domain code calls audit.log(...) during the request; the middleware turns
    # these into rows once the final status code is known.
    annotations: list[dict[str, Any]] = field(default_factory=list)
    # audit.suppress(): record nothing automatically for this request.
    suppressed: bool = False


_current: ContextVar[Optional[AuditContext]] = ContextVar("audit_context", default=None)


def current() -> Optional[AuditContext]:
    return _current.get()


def set_current(ctx: Optional[AuditContext]):
    return _current.set(ctx)


def reset_current(token) -> None:
    _current.reset(token)


def _parse_ip(value: str):
    try:
        return ipaddress.ip_address(value.strip())
    except ValueError:
        return None


def client_ip(scope: dict, headers: dict[str, str]) -> Optional[str]:
    """The real client address.

    The direct peer (``scope["client"]``) is used unless it is a configured
    trusted proxy (AUDIT_TRUSTED_PROXIES). Only then is X-Forwarded-For read,
    and the answer is its right-most address that is not itself a trusted
    proxy: entries to the left can be forged by the client and are ignored. A
    header from any other peer is ignored entirely, as is a malformed one.
    """
    client = scope.get("client")
    peer = str(client[0])[:64] if client else None
    peer_ip = _parse_ip(peer) if peer else None
    nets = settings.trusted_proxy_networks
    if peer_ip is None or not nets or not any(peer_ip in n for n in nets):
        return peer

    hops = [h.strip() for h in headers.get("x-forwarded-for", "").split(",") if h.strip()]
    if not hops:
        return peer
    parsed = [_parse_ip(h) for h in hops]
    if any(p is None for p in parsed):
        return peer  # malformed header: do not guess
    for ip in reversed(parsed):
        if not any(ip in n for n in nets):
            return str(ip)[:64]
    return str(parsed[0])[:64]  # every hop was a trusted proxy: the leftmost is the origin


def new_request_id(headers: dict[str, str]) -> str:
    supplied = headers.get("x-request-id", "")
    return supplied if _REQUEST_ID_OK.match(supplied) else uuid.uuid4().hex
