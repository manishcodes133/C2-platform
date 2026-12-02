"""
RTSP source helpers and connectivity probe
==========================================
Pure-asyncio RTSP client (no new dependency) used to validate native camera
sources before they are registered with MediaMTX.

The probe sends ``DESCRIBE`` (with Basic or Digest authentication when the
camera asks for it) and accepts the source only when the SDP answer contains a
video track. Results carry a stable ``code`` that is safe to show to users;
credentials and credential-bearing URLs never appear in results, exceptions or
logs.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import os
import re
from dataclasses import dataclass, field
from typing import Optional
from urllib.parse import quote, unquote, urlsplit

logger = logging.getLogger(__name__)

MAX_HEADER_BYTES = 16 * 1024
MAX_BODY_BYTES = 64 * 1024
USER_AGENT = "C2-Platform-NativeCamera/1.0"
_PATH_RE = re.compile(r"^/[^\s\x00-\x1f\x7f@#]*$")


class RtspUrlError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class RtspSource:
    """A credential-free RTSP source. Credentials travel separately."""

    host: str          # IP literal, as validated by the network policy
    port: int
    path: str          # starts with "/", may include a query string

    def url(self, username: Optional[str] = None, password: Optional[str] = None) -> str:
        host = f"[{self.host}]" if ":" in self.host else self.host
        auth = ""
        if username:
            auth = quote(username, safe="")
            if password:
                auth += ":" + quote(password, safe="")
            auth += "@"
        return f"rtsp://{auth}{host}:{self.port}{self.path}"

    @property
    def public_url(self) -> str:
        return self.url()


def normalize_path(path: Optional[str]) -> str:
    text = (path or "").strip()
    if not text:
        return "/"
    if not text.startswith("/"):
        text = "/" + text
    if not _PATH_RE.match(text) or len(text) > 1024:
        raise RtspUrlError("invalid_rtsp_path", "RTSP path contains characters that are not allowed")
    return text


@dataclass
class ParsedRtspUrl:
    host: str
    port: Optional[int]
    path: str
    username: Optional[str] = None
    password: Optional[str] = None


def parse_rtsp_url(value: str) -> ParsedRtspUrl:
    """Split a user-entered rtsp:// URL into parts; credentials come out separately."""
    text = (value or "").strip()
    if len(text) > 2048 or any(ord(c) < 32 for c in text) or "\\" in text:
        raise RtspUrlError("invalid_rtsp_url", "RTSP URL is malformed")
    try:
        parts = urlsplit(text)
        port = parts.port
    except ValueError:
        raise RtspUrlError("invalid_rtsp_url", "RTSP URL is malformed") from None
    if parts.scheme.lower() != "rtsp":
        raise RtspUrlError("invalid_rtsp_scheme", "Only rtsp:// URLs are supported")
    if not parts.hostname:
        raise RtspUrlError("invalid_rtsp_url", "RTSP URL has no host")
    if parts.fragment:
        raise RtspUrlError("invalid_rtsp_url", "RTSP URL must not contain a fragment")
    path = parts.path or "/"
    if parts.query:
        path = f"{path}?{parts.query}"
    return ParsedRtspUrl(
        host=parts.hostname,
        port=port,
        path=normalize_path(path),
        username=unquote(parts.username) if parts.username else None,
        password=unquote(parts.password) if parts.password else None,
    )


# ─── Probe ────────────────────────────────────────────────────────────────────

@dataclass
class ProbeResult:
    ok: bool
    code: str
    message: str
    status_code: Optional[int] = None
    has_video: bool = False
    has_audio: bool = False
    video_codec: Optional[str] = None
    details: dict = field(default_factory=dict)

    def public(self) -> dict:
        return {
            "ok": self.ok, "code": self.code, "message": self.message,
            "has_video": self.has_video, "has_audio": self.has_audio,
            "video_codec": self.video_codec,
        }


_MESSAGES = {
    "ok": "Stream is reachable and provides video",
    "timeout": "The camera did not answer in time",
    "unreachable": "The camera could not be reached",
    "connection_refused": "The camera refused the RTSP connection",
    "auth_failed": "The camera rejected the credentials",
    "auth_required": "The camera requires credentials",
    "stream_not_found": "The camera has no stream at this path",
    "no_video": "The stream does not contain a video track",
    "protocol_error": "The camera sent an invalid RTSP response",
    "rtsp_error": "The camera returned an RTSP error",
}


def _result(code: str, **kwargs) -> ProbeResult:
    return ProbeResult(ok=code == "ok", code=code, message=_MESSAGES.get(code, code), **kwargs)


def _parse_challenge(header: str) -> tuple[str, dict]:
    scheme, _, rest = header.strip().partition(" ")
    params = {k.lower(): v for k, v in re.findall(r'(\w+)\s*=\s*"?([^",]*)"?', rest)}
    return scheme.lower(), params


def _authorization(challenges: list[str], username: str, password: str, uri: str) -> Optional[str]:
    parsed = [_parse_challenge(c) for c in challenges]
    for scheme, params in parsed:
        if scheme == "digest" and params.get("nonce"):
            realm, nonce = params.get("realm", ""), params["nonce"]
            algorithm = params.get("algorithm", "MD5").upper()
            if algorithm not in ("MD5", ""):
                continue
            ha1 = hashlib.md5(f"{username}:{realm}:{password}".encode()).hexdigest()
            ha2 = hashlib.md5(f"DESCRIBE:{uri}".encode()).hexdigest()
            qop = params.get("qop", "")
            if "auth" in [q.strip() for q in qop.split(",")]:
                cnonce = base64.b16encode(os.urandom(8)).decode().lower()
                nc = "00000001"
                response = hashlib.md5(f"{ha1}:{nonce}:{nc}:{cnonce}:auth:{ha2}".encode()).hexdigest()
                return (f'Digest username="{username}", realm="{realm}", nonce="{nonce}", uri="{uri}", '
                        f'response="{response}", qop=auth, nc={nc}, cnonce="{cnonce}"'
                        + (f', opaque="{params["opaque"]}"' if params.get("opaque") else ""))
            response = hashlib.md5(f"{ha1}:{nonce}:{ha2}".encode()).hexdigest()
            return (f'Digest username="{username}", realm="{realm}", nonce="{nonce}", uri="{uri}", '
                    f'response="{response}"' + (f', opaque="{params["opaque"]}"' if params.get("opaque") else ""))
    for scheme, _params in parsed:
        if scheme == "basic":
            token = base64.b64encode(f"{username}:{password}".encode()).decode()
            return f"Basic {token}"
    return None


async def _describe(source: RtspSource, timeout: float, authorization: Optional[str], cseq: int):
    """One DESCRIBE exchange on a fresh connection. Returns (status, headers, body)."""
    uri = source.public_url
    reader, writer = await asyncio.wait_for(
        asyncio.open_connection(source.host, source.port), timeout=timeout
    )
    try:
        lines = [f"DESCRIBE {uri} RTSP/1.0", f"CSeq: {cseq}", "Accept: application/sdp",
                 f"User-Agent: {USER_AGENT}"]
        if authorization:
            lines.append(f"Authorization: {authorization}")
        writer.write(("\r\n".join(lines) + "\r\n\r\n").encode())
        await asyncio.wait_for(writer.drain(), timeout=timeout)

        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=timeout)
        if len(head) > MAX_HEADER_BYTES:
            raise ValueError("header too large")
        text = head.decode("latin-1")
        status_line, *header_lines = text.split("\r\n")
        match = re.match(r"^RTSP/1\.\d (\d{3})", status_line)
        if not match:
            raise ValueError("not an RTSP response")
        status = int(match.group(1))
        headers: dict[str, list[str]] = {}
        for line in header_lines:
            if ":" in line:
                key, _, value = line.partition(":")
                headers.setdefault(key.strip().lower(), []).append(value.strip())
        length = int((headers.get("content-length") or ["0"])[0] or 0)
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError("body too large")
        body = b""
        if length:
            body = await asyncio.wait_for(reader.readexactly(length), timeout=timeout)
        return status, headers, body.decode("utf-8", "replace")
    finally:
        writer.close()
        try:
            await asyncio.wait_for(writer.wait_closed(), timeout=1)
        except Exception:  # noqa: BLE001 - closing is best effort
            pass


def _analyse_sdp(sdp: str) -> tuple[bool, bool, Optional[str]]:
    has_video = has_audio = False
    codec = None
    current = None
    for line in sdp.splitlines():
        line = line.strip()
        if line.startswith("m="):
            current = line[2:].split(" ", 1)[0].lower()
            has_video = has_video or current == "video"
            has_audio = has_audio or current == "audio"
        elif line.startswith("a=rtpmap:") and current == "video" and codec is None:
            parts = line.split(" ", 1)
            if len(parts) == 2:
                codec = parts[1].split("/", 1)[0].upper()
    return has_video, has_audio, codec


async def probe_rtsp(
    source: RtspSource,
    username: Optional[str] = None,
    password: Optional[str] = None,
    timeout: Optional[float] = None,
) -> ProbeResult:
    """Check that ``source`` answers DESCRIBE with a video track. Never raises."""
    if timeout is None:
        from app.config import settings
        timeout = float(getattr(settings, "NATIVE_CAMERA_PROBE_TIMEOUT_SECONDS", 5.0))
    try:
        status, headers, body = await _describe(source, timeout, None, 1)
        if status == 401:
            if not username:
                return _result("auth_required", status_code=401)
            authorization = _authorization(headers.get("www-authenticate", []), username, password or "",
                                           source.public_url)
            if authorization is None:
                return _result("auth_failed", status_code=401)
            status, headers, body = await _describe(source, timeout, authorization, 2)
            if status == 401:
                return _result("auth_failed", status_code=401)
        if status == 404:
            return _result("stream_not_found", status_code=404)
        if status != 200:
            return _result("rtsp_error", status_code=status)
        has_video, has_audio, codec = _analyse_sdp(body)
        if not has_video:
            return _result("no_video", status_code=200, has_audio=has_audio)
        return _result("ok", status_code=200, has_video=True, has_audio=has_audio, video_codec=codec)
    except asyncio.TimeoutError:
        return _result("timeout")
    except ConnectionRefusedError:
        return _result("connection_refused")
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ValueError, UnicodeError):
        return _result("protocol_error")
    except OSError:
        return _result("unreachable")
