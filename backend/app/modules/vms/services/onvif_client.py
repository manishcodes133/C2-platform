"""
Minimal ONVIF client
====================
Just enough ONVIF (SOAP 1.2 over the existing httpx dependency) to register a
camera: device information, media service discovery (Media2 preferred, Media1
fallback), media profiles and RTSP stream URIs, plus a unicast WS-Discovery
probe to one address.

Security:
    - Authentication uses WS-Security UsernameToken with PasswordDigest; the
      password is never sent in clear and never logged.
    - Responses containing a DTD or entity declaration are rejected (no XML
      entity expansion); response size is capped.
    - Every service address (XAddr) and stream URI returned by the camera is
      pinned to the IP address the administrator entered, so a camera cannot
      redirect the backend to another host. Ports are re-validated.
    - Credentials embedded in returned stream URIs are discarded.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import os
import uuid
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlsplit

import httpx

from .native_network_policy import IPAddress, check_port, url_host
from .rtsp_probe import RtspUrlError, normalize_path

MAX_RESPONSE_BYTES = 1024 * 1024

NS = {
    "s": "http://www.w3.org/2003/05/soap-envelope",
    "tds": "http://www.onvif.org/ver10/device/wsdl",
    "trt": "http://www.onvif.org/ver10/media/wsdl",
    "tr2": "http://www.onvif.org/ver20/media/wsdl",
    "tt": "http://www.onvif.org/ver10/schema",
    "wsa": "http://schemas.xmlsoap.org/ws/2004/08/addressing",
    "d": "http://schemas.xmlsoap.org/ws/2005/04/discovery",
}
MEDIA1_NS = NS["trt"]
MEDIA2_NS = NS["tr2"]


class OnvifError(Exception):
    """Safe-to-display ONVIF failure. ``code`` is stable for the UI."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class OnvifProfile:
    token: str
    name: str
    encoding: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    rtsp_port: Optional[int] = None
    rtsp_path: Optional[str] = None
    stream_error: Optional[str] = None

    def public(self) -> dict:
        return {
            "token": self.token, "name": self.name, "encoding": self.encoding,
            "width": self.width, "height": self.height,
            "resolution": f"{self.width}x{self.height}" if self.width and self.height else None,
            "rtsp_port": self.rtsp_port, "rtsp_path": self.rtsp_path,
            "stream_error": self.stream_error,
        }


@dataclass
class OnvifCameraInfo:
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    firmware_version: Optional[str] = None
    serial_number: Optional[str] = None
    hardware_id: Optional[str] = None
    media_service: Optional[str] = None      # "media2" | "media1"
    profiles: list[OnvifProfile] = field(default_factory=list)

    def public(self) -> dict:
        return {
            "manufacturer": self.manufacturer, "model": self.model,
            "firmware_version": self.firmware_version, "serial_number": self.serial_number,
            "hardware_id": self.hardware_id, "media_service": self.media_service,
            "profiles": [p.public() for p in self.profiles],
        }


# ─── XML helpers ──────────────────────────────────────────────────────────────

def safe_parse(content: bytes) -> ET.Element:
    if len(content) > MAX_RESPONSE_BYTES:
        raise OnvifError("invalid_response", "The camera response is too large")
    head = content[:4096].upper()
    if b"<!DOCTYPE" in head or b"<!ENTITY" in content.upper():
        raise OnvifError("invalid_response", "The camera response contains a forbidden XML declaration")
    try:
        return ET.fromstring(content)
    except ET.ParseError:
        raise OnvifError("not_onvif", "The device did not return a valid ONVIF response") from None


def _text(element: Optional[ET.Element], path: str) -> Optional[str]:
    if element is None:
        return None
    found = element.find(path, NS)
    if found is None or found.text is None:
        return None
    value = found.text.strip()
    return value or None


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _security_header(username: str, password: str) -> str:
    nonce = os.urandom(16)
    created = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    digest = base64.b64encode(hashlib.sha1(nonce + created.encode() + password.encode()).digest()).decode()
    return (
        '<Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/'
        'oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>'
        f"{_xml_escape(username)}</Username>"
        '<Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0'
        f'#PasswordDigest">{digest}</Password>'
        '<Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0'
        f'#Base64Binary">{base64.b64encode(nonce).decode()}</Nonce>'
        '<Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">'
        f"{created}</Created></UsernameToken></Security>"
    )


def _xml_escape(value: str) -> str:
    return (value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&apos;"))


def _envelope(body: str, username: Optional[str], password: Optional[str]) -> bytes:
    header = _security_header(username, password or "") if username else ""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<s:Envelope xmlns:s="{NS["s"]}" xmlns:tds="{NS["tds"]}" xmlns:trt="{NS["trt"]}" '
        f'xmlns:tr2="{NS["tr2"]}" xmlns:tt="{NS["tt"]}">'
        f"<s:Header>{header}</s:Header><s:Body>{body}</s:Body></s:Envelope>"
    ).encode()


# ─── Client ───────────────────────────────────────────────────────────────────

class OnvifClient:
    def __init__(
        self,
        address: IPAddress,
        port: int,
        username: Optional[str],
        password: Optional[str],
        timeout: float,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ):
        self.address = address
        self.port = check_port(port, "ONVIF port")
        self.username = username or None
        self.password = password or ""
        self.timeout = timeout
        self._transport = transport
        self.device_url = f"http://{url_host(address)}:{self.port}/onvif/device_service"

    def pin_service_url(self, xaddr: Optional[str]) -> Optional[str]:
        """Keep the path and port the camera advertises, but always our address."""
        if not xaddr:
            return None
        try:
            parts = urlsplit(xaddr.strip().split()[0])
            port = parts.port or (443 if parts.scheme == "https" else 80)
        except (ValueError, IndexError):
            return None
        if parts.scheme not in ("http", "https"):
            return None
        port = check_port(port, "ONVIF service port")
        path = parts.path or "/"
        return f"{parts.scheme}://{url_host(self.address)}:{port}{path}"

    async def _call(self, url: str, body: str, action: str) -> ET.Element:
        headers = {"Content-Type": f'application/soap+xml; charset=utf-8; action="{action}"'}
        try:
            async with httpx.AsyncClient(
                timeout=self.timeout, transport=self._transport, follow_redirects=False,
                verify=False,  # cameras commonly use self-signed certificates on a closed network
            ) as client:
                response = await client.post(url, content=_envelope(body, self.username, self.password),
                                             headers=headers)
        except httpx.TimeoutException:
            raise OnvifError("timeout", "The camera did not answer in time") from None
        except httpx.ConnectError:
            raise OnvifError("unreachable", "The camera could not be reached") from None
        except httpx.HTTPError:
            raise OnvifError("unreachable", "The ONVIF request failed") from None

        if response.status_code in (401, 403):
            raise OnvifError("auth_failed", "The camera rejected the credentials")
        root = safe_parse(response.content)
        fault = root.find(".//s:Fault", NS)
        if fault is not None:
            codes = " ".join(_local(e.text or "") for e in fault.iter() if _local(e.tag) == "Value")
            reason = " ".join((e.text or "") for e in fault.iter() if _local(e.tag) == "Text").lower()
            if "notauthorized" in codes.lower() or "not authorized" in reason or "sender not authorized" in reason:
                raise OnvifError("auth_failed", "The camera rejected the credentials")
            if "actionnotsupported" in codes.lower():
                raise OnvifError("not_supported", "The camera does not support this ONVIF operation")
            raise OnvifError("onvif_fault", "The camera returned an ONVIF error")
        if response.status_code >= 400:
            raise OnvifError("not_onvif", "The device did not accept the ONVIF request")
        body_el = root.find("s:Body", NS)
        if body_el is None:
            raise OnvifError("not_onvif", "The device did not return a valid ONVIF response")
        return body_el

    # Device service -----------------------------------------------------------

    async def device_information(self) -> dict:
        body = await self._call(self.device_url, "<tds:GetDeviceInformation/>",
                                "http://www.onvif.org/ver10/device/wsdl/GetDeviceInformation")
        info = body.find("tds:GetDeviceInformationResponse", NS)
        return {
            "manufacturer": _text(info, "tds:Manufacturer"),
            "model": _text(info, "tds:Model"),
            "firmware_version": _text(info, "tds:FirmwareVersion"),
            "serial_number": _text(info, "tds:SerialNumber"),
            "hardware_id": _text(info, "tds:HardwareId"),
        }

    async def media_services(self) -> dict[str, str]:
        """Namespace -> pinned XAddr, from GetServices with GetCapabilities fallback."""
        found: dict[str, str] = {}
        try:
            body = await self._call(
                self.device_url,
                "<tds:GetServices><tds:IncludeCapability>false</tds:IncludeCapability></tds:GetServices>",
                "http://www.onvif.org/ver10/device/wsdl/GetServices",
            )
            for service in body.iter(f"{{{NS['tds']}}}Service"):
                namespace = _text(service, "tds:Namespace")
                xaddr = self.pin_service_url(_text(service, "tds:XAddr"))
                if namespace in (MEDIA1_NS, MEDIA2_NS) and xaddr:
                    found[namespace] = xaddr
        except OnvifError as exc:
            if exc.code in ("auth_failed", "timeout", "unreachable"):
                raise
        if not found:
            body = await self._call(
                self.device_url,
                "<tds:GetCapabilities><tds:Category>Media</tds:Category></tds:GetCapabilities>",
                "http://www.onvif.org/ver10/device/wsdl/GetCapabilities",
            )
            xaddr = self.pin_service_url(_text(body, ".//tt:Media/tt:XAddr"))
            if xaddr:
                found[MEDIA1_NS] = xaddr
        return found

    # Media service ------------------------------------------------------------

    async def _profiles_media2(self, url: str) -> list[OnvifProfile]:
        body = await self._call(url, "<tr2:GetProfiles><tr2:Type>All</tr2:Type></tr2:GetProfiles>",
                                "http://www.onvif.org/ver20/media/wsdl/GetProfiles")
        profiles = []
        for el in body.iter(f"{{{NS['tr2']}}}Profiles"):
            token = el.get("token")
            if not token:
                continue
            enc = el.find(".//tr2:Configurations/tr2:VideoEncoder", NS)
            profiles.append(OnvifProfile(
                token=token, name=_text(el, "tt:Name") or token,
                encoding=_text(enc, "tt:Encoding"),
                width=_int(_text(enc, "tt:Resolution/tt:Width")),
                height=_int(_text(enc, "tt:Resolution/tt:Height")),
            ))
        return profiles

    async def _profiles_media1(self, url: str) -> list[OnvifProfile]:
        body = await self._call(url, "<trt:GetProfiles/>", "http://www.onvif.org/ver10/media/wsdl/GetProfiles")
        profiles = []
        for el in body.iter(f"{{{NS['trt']}}}Profiles"):
            token = el.get("token")
            if not token:
                continue
            enc = el.find("tt:VideoEncoderConfiguration", NS)
            profiles.append(OnvifProfile(
                token=token, name=_text(el, "tt:Name") or token,
                encoding=_text(enc, "tt:Encoding"),
                width=_int(_text(enc, "tt:Resolution/tt:Width")),
                height=_int(_text(enc, "tt:Resolution/tt:Height")),
            ))
        return profiles

    async def _stream_uri(self, namespace: str, url: str, token: str) -> str:
        safe_token = _xml_escape(token)
        if namespace == MEDIA2_NS:
            body = await self._call(
                url,
                f"<tr2:GetStreamUri><tr2:Protocol>RTSP</tr2:Protocol>"
                f"<tr2:ProfileToken>{safe_token}</tr2:ProfileToken></tr2:GetStreamUri>",
                "http://www.onvif.org/ver20/media/wsdl/GetStreamUri",
            )
            return _text(body, "tr2:GetStreamUriResponse/tr2:Uri") or ""
        body = await self._call(
            url,
            "<trt:GetStreamUri><trt:StreamSetup><tt:Stream>RTP-Unicast</tt:Stream>"
            "<tt:Transport><tt:Protocol>RTSP</tt:Protocol></tt:Transport></trt:StreamSetup>"
            f"<trt:ProfileToken>{safe_token}</trt:ProfileToken></trt:GetStreamUri>",
            "http://www.onvif.org/ver10/media/wsdl/GetStreamUri",
        )
        return _text(body, "trt:GetStreamUriResponse/trt:MediaUri/tt:Uri") or ""

    def pin_stream_uri(self, uri: str) -> tuple[int, str]:
        """Return (port, path) of an RTSP URI, discarding its host and any credentials."""
        try:
            parts = urlsplit((uri or "").strip())
            port = parts.port or 554
        except ValueError:
            raise RtspUrlError("invalid_rtsp_url", "The camera returned an invalid stream URI") from None
        if parts.scheme.lower() != "rtsp":
            raise RtspUrlError("invalid_rtsp_scheme", "The camera returned a non-RTSP stream URI")
        path = parts.path or "/"
        if parts.query:
            path = f"{path}?{parts.query}"
        return check_port(port, "RTSP port"), normalize_path(path)

    async def inspect(self) -> OnvifCameraInfo:
        info = OnvifCameraInfo(**await self.device_information())
        services = await self.media_services()
        if not services:
            raise OnvifError("no_media_service", "The camera does not expose an ONVIF media service")
        last_error: Optional[OnvifError] = None
        for namespace, label, loader in (
            (MEDIA2_NS, "media2", self._profiles_media2),
            (MEDIA1_NS, "media1", self._profiles_media1),
        ):
            url = services.get(namespace)
            if not url:
                continue
            try:
                profiles = await loader(url)
            except OnvifError as exc:
                if exc.code in ("auth_failed", "timeout", "unreachable"):
                    raise
                last_error = exc
                continue
            if not profiles:
                continue
            for profile in profiles:
                try:
                    profile.rtsp_port, profile.rtsp_path = self.pin_stream_uri(
                        await self._stream_uri(namespace, url, profile.token)
                    )
                except OnvifError as exc:
                    if exc.code in ("auth_failed", "timeout", "unreachable"):
                        raise
                    profile.stream_error = exc.code
                except (RtspUrlError, ValueError) as exc:
                    profile.stream_error = getattr(exc, "code", "invalid_rtsp_url")
            info.media_service = label
            info.profiles = profiles
            return info
        if last_error is not None:
            raise last_error
        raise OnvifError("no_profiles", "The camera reported no media profiles")


def _int(value: Optional[str]) -> Optional[int]:
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


# ─── WS-Discovery (unicast to one address) ────────────────────────────────────

def _probe_message(message_id: str) -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<s:Envelope xmlns:s="{NS["s"]}" xmlns:a="{NS["wsa"]}" xmlns:d="{NS["d"]}" '
        'xmlns:dn="http://www.onvif.org/ver10/network/wsdl">'
        "<s:Header><a:Action s:mustUnderstand=\"1\">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe"
        f"</a:Action><a:MessageID>urn:uuid:{message_id}</a:MessageID>"
        "<a:ReplyTo><a:Address>http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address>"
        "</a:ReplyTo><a:To s:mustUnderstand=\"1\">urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To>"
        "</s:Header><s:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></s:Body>"
        "</s:Envelope>"
    ).encode()


async def ws_discovery_probe(address: IPAddress, timeout: float) -> Optional[dict]:
    """Send one WS-Discovery Probe to ``address`` (UDP 3702). No multicast, no scanning.

    Returns ``{"onvif_ports": [...], "scopes": [...]}`` or None if nothing answered.
    """
    loop = asyncio.get_running_loop()
    received: asyncio.Future = loop.create_future()

    class _Protocol(asyncio.DatagramProtocol):
        def datagram_received(self, data, addr):
            if addr[0] == str(address) and not received.done():
                received.set_result(data)

    transport, _ = await loop.create_datagram_endpoint(
        _Protocol, remote_addr=(str(address), 3702),
    )
    try:
        transport.sendto(_probe_message(str(uuid.uuid4())))
        try:
            data = await asyncio.wait_for(received, timeout=timeout)
        except asyncio.TimeoutError:
            return None
    finally:
        transport.close()

    root = safe_parse(data)
    xaddrs = (_text(root, ".//d:ProbeMatch/d:XAddrs") or "").split()
    scopes = (_text(root, ".//d:ProbeMatch/d:Scopes") or "").split()
    ports = []
    for xaddr in xaddrs:
        try:
            parts = urlsplit(xaddr)
            port = parts.port or (443 if parts.scheme == "https" else 80)
            if port not in ports:
                ports.append(check_port(port))
        except ValueError:
            continue
    return {"onvif_ports": ports, "scopes": [s for s in scopes if s.startswith("onvif://")][:20]}
