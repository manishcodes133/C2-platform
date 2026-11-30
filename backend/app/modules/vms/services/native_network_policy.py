"""
Native camera network policy
============================
Fail-closed allowlist for every connection the backend (or MediaMTX, on the
backend's behalf) makes to a native ONVIF/RTSP camera.

Rules:
    - Targets are IP literals only (no DNS names), so a name cannot be rebound
      to another address between validation and connection.
    - The address must fall inside NATIVE_CAMERA_ALLOWED_NETWORKS. An empty
      list denies every target.
    - Loopback, link-local (including cloud metadata), multicast, unspecified
      and reserved addresses are always denied, even if an allowed network
      contains them.
    - Ports must be 1-65535.
"""

from __future__ import annotations

import ipaddress
from typing import Iterable, Optional, Union

IPAddress = Union[ipaddress.IPv4Address, ipaddress.IPv6Address]


class NativeTargetDenied(ValueError):
    """Raised when a camera target is not permitted. ``code`` is safe to return."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _configured_networks() -> list[str]:
    from app.config import settings

    return list(getattr(settings, "NATIVE_CAMERA_ALLOWED_NETWORKS", []) or [])


def parse_networks(raw: Iterable[str]) -> list[ipaddress._BaseNetwork]:
    networks = []
    for item in raw:
        try:
            networks.append(ipaddress.ip_network(str(item).strip(), strict=False))
        except ValueError:
            # A malformed entry never widens access; it is simply ignored.
            continue
    return networks


def is_configured(raw: Optional[Iterable[str]] = None) -> bool:
    return bool(parse_networks(_configured_networks() if raw is None else raw))


def check_port(port: object, field: str = "port") -> int:
    try:
        value = int(port)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        raise NativeTargetDenied("invalid_port", f"{field} must be a number between 1 and 65535") from None
    if not 1 <= value <= 65535:
        raise NativeTargetDenied("invalid_port", f"{field} must be between 1 and 65535")
    return value


def check_host(host: object, networks: Optional[Iterable[str]] = None) -> IPAddress:
    """Validate a camera address and return it as an ip_address."""
    text = str(host or "").strip()
    if text.startswith("[") and text.endswith("]"):
        text = text[1:-1]
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        raise NativeTargetDenied("invalid_address", "IP address must be a literal IPv4 or IPv6 address") from None

    if (
        address.is_loopback or address.is_link_local or address.is_multicast
        or address.is_unspecified or address.is_reserved
    ):
        raise NativeTargetDenied("address_not_permitted", "This address type is never permitted for cameras")

    allowed = parse_networks(_configured_networks() if networks is None else networks)
    if not allowed:
        raise NativeTargetDenied(
            "allowlist_not_configured",
            "Native camera networks are not configured (NATIVE_CAMERA_ALLOWED_NETWORKS)",
        )
    if not any(address.version == net.version and address in net for net in allowed):
        raise NativeTargetDenied("address_not_permitted", "IP address is outside the permitted camera networks")
    return address


def url_host(address: IPAddress) -> str:
    """Host part for a URL (IPv6 literals need brackets)."""
    return f"[{address}]" if address.version == 6 else str(address)
