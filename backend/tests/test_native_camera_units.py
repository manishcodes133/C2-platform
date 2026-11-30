"""Unit tests for native camera building blocks (no database, no real cameras).

- Network policy (SSRF allowlist)
- RTSP URL parsing / credential separation
- RTSP probe against an in-process fake RTSP server (Basic + Digest auth)
- ONVIF client against a mocked SOAP transport

These are MOCKED tests: they prove protocol handling and error mapping, not
that any particular physical camera works.
"""

from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import re
import sys
import unittest
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules.vms.services.native_network_policy import (  # noqa: E402
    NativeTargetDenied, check_host, check_port, is_configured,
)
from app.modules.vms.services.rtsp_probe import (  # noqa: E402
    RtspSource, RtspUrlError, normalize_path, parse_rtsp_url, probe_rtsp,
)
from app.modules.vms.services.onvif_client import OnvifClient, OnvifError, safe_parse  # noqa: E402

NETS = ["10.20.0.0/16", "fd00:20::/64"]


# ─── Network policy ───────────────────────────────────────────────────────────

class NetworkPolicyTests(unittest.TestCase):
    def test_empty_allowlist_denies_everything(self):
        with self.assertRaises(NativeTargetDenied) as ctx:
            check_host("10.20.1.5", networks=[])
        self.assertEqual(ctx.exception.code, "allowlist_not_configured")
        self.assertFalse(is_configured([]))

    def test_allowed_address(self):
        self.assertEqual(check_host("10.20.1.5", networks=NETS), ipaddress.ip_address("10.20.1.5"))
        self.assertEqual(str(check_host("[fd00:20::5]", networks=NETS)), "fd00:20::5")

    def test_outside_allowlist_denied(self):
        with self.assertRaises(NativeTargetDenied) as ctx:
            check_host("10.21.0.1", networks=NETS)
        self.assertEqual(ctx.exception.code, "address_not_permitted")

    def test_dangerous_addresses_always_denied_even_if_listed(self):
        wide = ["0.0.0.0/0", "::/0"]
        for host in ("127.0.0.1", "169.254.169.254", "224.0.0.1", "0.0.0.0", "::1", "fe80::1", "240.0.0.1"):
            with self.subTest(host=host), self.assertRaises(NativeTargetDenied):
                check_host(host, networks=wide)

    def test_hostnames_and_garbage_rejected(self):
        for host in ("camera.local", "10.20.1.5:554", "http://10.20.1.5", "", None, "10.20.1.5/24"):
            with self.subTest(host=host), self.assertRaises(NativeTargetDenied) as ctx:
                check_host(host, networks=NETS)
            self.assertEqual(ctx.exception.code, "invalid_address")

    def test_malformed_allowlist_entries_never_widen_access(self):
        with self.assertRaises(NativeTargetDenied):
            check_host("10.20.1.5", networks=["not-a-cidr", "10.99.0.0/16"])

    def test_ports(self):
        self.assertEqual(check_port("554"), 554)
        for bad in (0, 65536, "x", None, -1):
            with self.subTest(port=bad), self.assertRaises(NativeTargetDenied):
                check_port(bad)


# ─── RTSP URLs ────────────────────────────────────────────────────────────────

class RtspUrlTests(unittest.TestCase):
    def test_parse_splits_credentials_out(self):
        parsed = parse_rtsp_url("rtsp://admin:p%40ss@10.20.1.5:8554/Streaming/Channels/101?transportmode=unicast")
        self.assertEqual((parsed.host, parsed.port), ("10.20.1.5", 8554))
        self.assertEqual(parsed.path, "/Streaming/Channels/101?transportmode=unicast")
        self.assertEqual((parsed.username, parsed.password), ("admin", "p@ss"))

    def test_invalid_urls(self):
        for value in ("http://10.20.1.5/x", "rtsp://", "rtsp://10.20.1.5:99999/x", "rtsp://10.20.1.5/a b",
                      "rtsp://10.20.1.5/x#frag", "rtsp://10.20.1.5/\x00"):
            with self.subTest(value=value), self.assertRaises(RtspUrlError):
                parse_rtsp_url(value)

    def test_path_normalization(self):
        self.assertEqual(normalize_path("live/main"), "/live/main")
        self.assertEqual(normalize_path(None), "/")
        with self.assertRaises(RtspUrlError):
            normalize_path("/x@evil")

    def test_source_url_and_public_url(self):
        src = RtspSource("10.20.1.5", 554, "/live")
        self.assertEqual(src.public_url, "rtsp://10.20.1.5:554/live")
        self.assertEqual(src.url("ad:min", "p@ss/w"), "rtsp://ad%3Amin:p%40ss%2Fw@10.20.1.5:554/live")
        self.assertEqual(RtspSource("fd00:20::5", 554, "/x").public_url, "rtsp://[fd00:20::5]:554/x")


# ─── RTSP probe against a fake RTSP server ────────────────────────────────────

SDP_VIDEO = ("v=0\r\no=- 0 0 IN IP4 0.0.0.0\r\ns=cam\r\nm=video 0 RTP/AVP 96\r\n"
             "a=rtpmap:96 H264/90000\r\nm=audio 0 RTP/AVP 97\r\na=rtpmap:97 PCMA/8000\r\n")
SDP_AUDIO_ONLY = "v=0\r\nm=audio 0 RTP/AVP 97\r\na=rtpmap:97 PCMA/8000\r\n"


class FakeRtspServer:
    """Answers DESCRIBE according to ``mode``; records request heads."""

    def __init__(self, mode: str, username="admin", password="secret", path="/live"):
        self.mode, self.username, self.password, self.path = mode, username, password, path
        self.requests: list[str] = []
        self.server = None
        self.port = None

    async def __aenter__(self):
        self.server = await asyncio.start_server(self._handle, "127.0.0.1", 0)
        self.port = self.server.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *exc):
        self.server.close()
        await self.server.wait_closed()

    def _authorized(self, head: str, uri: str) -> bool:
        match = re.search(r"Authorization: (.*)\r\n", head)
        if not match:
            return False
        value = match.group(1)
        if self.mode == "basic":
            import base64
            return value == "Basic " + base64.b64encode(f"{self.username}:{self.password}".encode()).decode()
        params = dict(re.findall(r'(\w+)="?([^",]*)"?', value))
        ha1 = hashlib.md5(f"{self.username}:cam:{self.password}".encode()).hexdigest()
        ha2 = hashlib.md5(f"DESCRIBE:{uri}".encode()).hexdigest()
        expected = hashlib.md5(f"{ha1}:n0nce:{ha2}".encode()).hexdigest()
        return params.get("response") == expected

    async def _handle(self, reader, writer):
        try:
            head = (await reader.readuntil(b"\r\n\r\n")).decode()
        except Exception:  # noqa: BLE001
            writer.close()
            return
        self.requests.append(head)
        if self.mode == "silent":
            await asyncio.sleep(5)
            writer.close()
            return
        uri = head.split(" ")[1]
        cseq = re.search(r"CSeq: (\d+)", head).group(1)

        def respond(status: str, extra: str = "", body: str = ""):
            msg = f"RTSP/1.0 {status}\r\nCSeq: {cseq}\r\n{extra}"
            if body:
                msg += f"Content-Type: application/sdp\r\nContent-Length: {len(body.encode())}\r\n"
            writer.write((msg + "\r\n" + body).encode())

        if not uri.endswith(self.path):
            respond("404 Not Found")
        elif self.mode in ("basic", "digest") and not self._authorized(head, uri):
            challenge = ('WWW-Authenticate: Basic realm="cam"\r\n' if self.mode == "basic"
                         else 'WWW-Authenticate: Digest realm="cam", nonce="n0nce"\r\n')
            respond("401 Unauthorized", challenge)
        elif self.mode == "audio_only":
            respond("200 OK", body=SDP_AUDIO_ONLY)
        elif self.mode == "garbage":
            writer.write(b"HTTP/1.1 200 OK\r\n\r\n")
        else:
            respond("200 OK", body=SDP_VIDEO)
        await writer.drain()
        writer.close()


class RtspProbeTests(unittest.IsolatedAsyncioTestCase):
    async def _probe(self, mode, user=None, pwd=None, path="/live", timeout=2.0):
        async with FakeRtspServer(mode) as server:
            result = await probe_rtsp(RtspSource("127.0.0.1", server.port, path), user, pwd, timeout=timeout)
            return result, server

    async def test_open_stream_with_video(self):
        result, _ = await self._probe("open")
        self.assertTrue(result.ok)
        self.assertEqual((result.code, result.video_codec, result.has_audio), ("ok", "H264", True))

    async def test_basic_auth_success(self):
        result, server = await self._probe("basic", "admin", "secret")
        self.assertTrue(result.ok)
        self.assertNotIn("secret", server.requests[0])  # first request carries no credentials

    async def test_digest_auth_success_and_password_never_sent(self):
        result, server = await self._probe("digest", "admin", "secret")
        self.assertTrue(result.ok)
        self.assertTrue(all("secret" not in r for r in server.requests))
        self.assertIn("Digest", server.requests[1])

    async def test_incorrect_credentials(self):
        result, _ = await self._probe("digest", "admin", "wrong")
        self.assertEqual(result.code, "auth_failed")
        self.assertFalse(result.ok)

    async def test_missing_credentials(self):
        result, _ = await self._probe("basic")
        self.assertEqual(result.code, "auth_required")

    async def test_wrong_path(self):
        result, _ = await self._probe("open", path="/nope")
        self.assertEqual(result.code, "stream_not_found")

    async def test_stream_without_video(self):
        result, _ = await self._probe("audio_only")
        self.assertEqual(result.code, "no_video")

    async def test_timeout(self):
        result, _ = await self._probe("silent", timeout=0.3)
        self.assertEqual(result.code, "timeout")

    async def test_not_rtsp(self):
        result, _ = await self._probe("garbage")
        self.assertEqual(result.code, "protocol_error")

    async def test_connection_refused(self):
        server = await asyncio.start_server(lambda r, w: None, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        server.close()
        await server.wait_closed()
        # Windows retries refused loopback connects for ~2s before failing; Linux fails at once.
        result = await probe_rtsp(RtspSource("127.0.0.1", port, "/live"), timeout=5.0)
        self.assertIn(result.code, ("connection_refused", "unreachable"))

    async def test_unreachable(self):
        from unittest.mock import patch

        async def boom(*_a, **_k):
            raise OSError("no route to host")

        with patch("asyncio.open_connection", boom):
            result = await probe_rtsp(RtspSource("10.20.1.5", 554, "/live"), "admin", "secret", timeout=1.0)
        self.assertEqual(result.code, "unreachable")
        self.assertNotIn("secret", repr(result.public()))


# ─── ONVIF ────────────────────────────────────────────────────────────────────

SOAP = ('<?xml version="1.0"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" '
        'xmlns:tds="http://www.onvif.org/ver10/device/wsdl" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" '
        'xmlns:tr2="http://www.onvif.org/ver20/media/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema">'
        '<s:Body>{}</s:Body></s:Envelope>')
DEVICE_INFO = SOAP.format(
    "<tds:GetDeviceInformationResponse><tds:Manufacturer>Acme</tds:Manufacturer><tds:Model>X1</tds:Model>"
    "<tds:FirmwareVersion>1.2</tds:FirmwareVersion><tds:SerialNumber>SN123</tds:SerialNumber>"
    "<tds:HardwareId>HW</tds:HardwareId></tds:GetDeviceInformationResponse>")
NOT_AUTHORIZED = SOAP.format(
    "<s:Fault><s:Code><s:Value>s:Sender</s:Value><s:Subcode><s:Value>ter:NotAuthorized</s:Value></s:Subcode>"
    "</s:Code><s:Reason><s:Text>Sender not Authorized</s:Text></s:Reason></s:Fault>")


def services(media2=True, media1=True, host="192.168.99.99"):
    items = ""
    if media2:
        items += (f"<tds:Service><tds:Namespace>http://www.onvif.org/ver20/media/wsdl</tds:Namespace>"
                  f"<tds:XAddr>http://{host}:8080/onvif/media2</tds:XAddr></tds:Service>")
    if media1:
        items += (f"<tds:Service><tds:Namespace>http://www.onvif.org/ver10/media/wsdl</tds:Namespace>"
                  f"<tds:XAddr>http://{host}:8080/onvif/media</tds:XAddr></tds:Service>")
    return SOAP.format(f"<tds:GetServicesResponse>{items}</tds:GetServicesResponse>")


def media2_profiles(*tokens):
    profiles = "".join(
        f'<tr2:Profiles token="{t}"><tt:Name>{n}</tt:Name><tr2:Configurations><tr2:VideoEncoder>'
        f"<tt:Encoding>H264</tt:Encoding><tt:Resolution><tt:Width>{w}</tt:Width><tt:Height>{h}</tt:Height>"
        f"</tt:Resolution></tr2:VideoEncoder></tr2:Configurations></tr2:Profiles>"
        for (t, n, w, h) in tokens)
    return SOAP.format(f"<tr2:GetProfilesResponse>{profiles}</tr2:GetProfilesResponse>")


class OnvifMock:
    def __init__(self, routes: dict[str, object]):
        self.routes = routes
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        action = re.search(r'action="[^"]*/(\w+)"', request.headers["content-type"]).group(1)
        reply = self.routes.get(action)
        if reply is None:
            return httpx.Response(400, content=SOAP.format(
                "<s:Fault><s:Code><s:Value>s:Receiver</s:Value><s:Subcode><s:Value>ter:ActionNotSupported"
                "</s:Value></s:Subcode></s:Code></s:Fault>"))
        if callable(reply):
            return reply(request)
        status, body = reply if isinstance(reply, tuple) else (200, reply)
        return httpx.Response(status, content=body.encode())


def client_for(mock: OnvifMock, user="admin", pwd="secret") -> OnvifClient:
    return OnvifClient(ipaddress.ip_address("10.20.1.5"), 80, user, pwd, 2.0,
                       transport=httpx.MockTransport(mock.handler))


def stream_uri_media2(request: httpx.Request) -> httpx.Response:
    token = re.search(rb"<tr2:ProfileToken>(\w+)</tr2:ProfileToken>", request.content).group(1).decode()
    uri = {"main": "rtsp://evil:pw@192.168.99.99:8554/Streaming/101",
           "sub": "rtsp://192.168.99.99/Streaming/102"}[token]
    return httpx.Response(200, content=SOAP.format(
        f"<tr2:GetStreamUriResponse><tr2:Uri>{uri}</tr2:Uri></tr2:GetStreamUriResponse>").encode())


class OnvifClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_successful_discovery_with_multiple_profiles(self):
        mock = OnvifMock({
            "GetDeviceInformation": DEVICE_INFO, "GetServices": services(),
            "GetProfiles": media2_profiles(("main", "MainStream", 1920, 1080), ("sub", "SubStream", 640, 360)),
            "GetStreamUri": stream_uri_media2,
        })
        info = await client_for(mock).inspect()
        self.assertEqual((info.manufacturer, info.model, info.serial_number), ("Acme", "X1", "SN123"))
        self.assertEqual(info.media_service, "media2")
        self.assertEqual([p.token for p in info.profiles], ["main", "sub"])
        main, sub = info.profiles
        self.assertEqual((main.rtsp_port, main.rtsp_path, main.width), (8554, "/Streaming/101", 1920))
        self.assertEqual((sub.rtsp_port, sub.rtsp_path), (554, "/Streaming/102"))
        # Every request went to the configured IP, never the host the camera advertised.
        self.assertTrue(all(r.url.host == "10.20.1.5" for r in mock.requests))
        public = repr(info.public())
        self.assertNotIn("evil", public)
        self.assertNotIn("192.168.99.99", public)
        # PasswordDigest: the clear password is never in a request body.
        self.assertTrue(all(b"secret" not in r.content for r in mock.requests))
        self.assertIn(b"PasswordDigest", mock.requests[0].content)

    async def test_invalid_credentials_http_401(self):
        mock = OnvifMock({"GetDeviceInformation": (401, "")})
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock, pwd="wrong").inspect()
        self.assertEqual(ctx.exception.code, "auth_failed")

    async def test_invalid_credentials_soap_fault(self):
        mock = OnvifMock({"GetDeviceInformation": (400, NOT_AUTHORIZED)})
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock, pwd="wrong").inspect()
        self.assertEqual(ctx.exception.code, "auth_failed")

    async def test_unreachable_camera(self):
        def refuse(request):
            raise httpx.ConnectError("refused", request=request)
        mock = OnvifMock({"GetDeviceInformation": refuse})
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock).inspect()
        self.assertEqual(ctx.exception.code, "unreachable")

    async def test_timeout(self):
        def slow(request):
            raise httpx.ReadTimeout("slow", request=request)
        mock = OnvifMock({"GetDeviceInformation": slow})
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock).inspect()
        self.assertEqual(ctx.exception.code, "timeout")

    async def test_missing_media_profiles(self):
        mock = OnvifMock({
            "GetDeviceInformation": DEVICE_INFO, "GetServices": services(),
            "GetProfiles": SOAP.format("<tr2:GetProfilesResponse/>"),
        })
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock).inspect()
        self.assertEqual(ctx.exception.code, "no_profiles")

    async def test_no_media_service(self):
        mock = OnvifMock({
            "GetDeviceInformation": DEVICE_INFO,
            "GetServices": services(media1=False, media2=False),
            "GetCapabilities": SOAP.format("<tds:GetCapabilitiesResponse/>"),
        })
        with self.assertRaises(OnvifError) as ctx:
            await client_for(mock).inspect()
        self.assertEqual(ctx.exception.code, "no_media_service")

    async def test_media1_fallback_via_get_capabilities(self):
        mock = OnvifMock({
            "GetDeviceInformation": DEVICE_INFO,
            "GetCapabilities": SOAP.format(
                "<tds:GetCapabilitiesResponse><tds:Capabilities><tt:Media><tt:XAddr>"
                "http://10.20.1.5/onvif/media</tt:XAddr></tt:Media></tds:Capabilities>"
                "</tds:GetCapabilitiesResponse>"),
            "GetProfiles": SOAP.format(
                '<trt:GetProfilesResponse><trt:Profiles token="p0"><tt:Name>Main</tt:Name>'
                "</trt:Profiles></trt:GetProfilesResponse>"),
            "GetStreamUri": SOAP.format(
                "<trt:GetStreamUriResponse><trt:MediaUri><tt:Uri>rtsp://10.20.1.5/live/0</tt:Uri>"
                "</trt:MediaUri></trt:GetStreamUriResponse>"),
        })
        info = await client_for(mock).inspect()
        self.assertEqual(info.media_service, "media1")
        self.assertEqual((info.profiles[0].token, info.profiles[0].rtsp_path), ("p0", "/live/0"))

    async def test_profile_with_bad_stream_uri_is_reported_not_fatal(self):
        mock = OnvifMock({
            "GetDeviceInformation": DEVICE_INFO, "GetServices": services(media1=False),
            "GetProfiles": media2_profiles(("main", "Main", 1, 1)),
            "GetStreamUri": SOAP.format(
                "<tr2:GetStreamUriResponse><tr2:Uri>http://x/y</tr2:Uri></tr2:GetStreamUriResponse>"),
        })
        info = await client_for(mock).inspect()
        self.assertEqual(info.profiles[0].stream_error, "invalid_rtsp_scheme")
        self.assertIsNone(info.profiles[0].rtsp_path)

    def test_xml_entities_rejected(self):
        evil = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>'
        with self.assertRaises(OnvifError) as ctx:
            safe_parse(evil)
        self.assertEqual(ctx.exception.code, "invalid_response")


if __name__ == "__main__":
    unittest.main()
