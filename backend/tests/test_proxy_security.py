import asyncio
import io
import socket
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from PIL import Image
from app.modules.vms.api import proxy_security as proxy

class DestinationTests(unittest.IsolatedAsyncioTestCase):
    def config(self, **kwargs):
        return SimpleNamespace(**({'VMS_PROXY_ALLOWED_ORIGINS':['https://camera.example:443'],
                                   'VMS_PROXY_ALLOWED_IPS':['10.20.30.40']} | kwargs))
    async def resolve(self,url,cfg=None,address='10.20.30.40'):
        with patch.object(asyncio.get_running_loop(),'getaddrinfo',AsyncMock(return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(address,443))])):
            return await proxy.approved_destination(url,cfg or self.config())
    async def test_approved_destination_is_pinned(self):
        original,pinned=await self.resolve('https://camera.example/snapshot?id=1')
        self.assertEqual(original.host,'camera.example');self.assertEqual(pinned.host,'10.20.30.40')
    async def test_unapproved_variants_denied(self):
        for url in ('https://other.example/a','http://camera.example/a','https://camera.example:444/a',
                    'https://user:pass@camera.example/a','https://camera.example/a#fragment',
                    'https://camera.example\\@other.example/a','file:///etc/passwd',
                    'https://camera.example\n/a','https://camera.example.evil/a'):
            with self.subTest(url=url), self.assertRaises(HTTPException):await self.resolve(url)
    async def test_dns_change_and_local_addresses_denied(self):
        for address in ('10.20.30.41','127.0.0.1','169.254.169.254','0.0.0.0','224.0.0.1'):
            with self.subTest(address=address),self.assertRaises(HTTPException):
                await self.resolve('https://camera.example/a',address=address)
    async def test_empty_policy_denies(self):
        with self.assertRaises(HTTPException):
            await self.resolve('https://camera.example/a',self.config(VMS_PROXY_ALLOWED_ORIGINS=[]))
    async def test_active_content_rejected_and_connections_closed(self):
        client=SimpleNamespace(aclose=AsyncMock())
        response=SimpleNamespace(headers={'content-type':'text/html'},aclose=AsyncMock())
        with patch.object(proxy,'open_media',AsyncMock(return_value=(client,response))):
            with self.assertRaises(HTTPException) as result:await proxy.image_response('https://camera.example/a')
        self.assertEqual(result.exception.status_code,415)
        client.aclose.assert_awaited_once();response.aclose.assert_awaited_once()
    async def test_redirect_rejected_tls_and_sni_preserved(self):
        response=SimpleNamespace(status_code=302,aclose=AsyncMock())
        client=SimpleNamespace(build_request=lambda *a,**k:k,send=AsyncMock(return_value=response),aclose=AsyncMock())
        import httpx
        with patch.object(proxy,'approved_destination',AsyncMock(return_value=(httpx.URL('https://camera.example/a'),httpx.URL('https://10.20.30.40/a')))),patch.object(proxy.httpx,'AsyncClient',return_value=client) as factory:
            with self.assertRaises(HTTPException):await proxy.open_media('https://camera.example/a')
        self.assertFalse(factory.call_args.kwargs['follow_redirects'])
        self.assertFalse(factory.call_args.kwargs['trust_env'])
        self.assertTrue(factory.call_args.kwargs['verify'].check_hostname)
        self.assertEqual(client.send.call_args.args[0]['extensions']['sni_hostname'],'camera.example')

class I2VEvidenceTests(unittest.IsolatedAsyncioTestCase):
    """i2V evidence snapshots: plain-HTTP recording server on a fixed origin."""
    ORIGIN='http://192.168.1.110:8732'
    def config(self):
        return SimpleNamespace(VMS_PROXY_ALLOWED_ORIGINS=[self.ORIGIN],VMS_PROXY_ALLOWED_IPS=['192.168.1.110'])
    async def resolve(self,url,address='192.168.1.110'):
        with patch.object(asyncio.get_running_loop(),'getaddrinfo',AsyncMock(return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(address,8732))])):
            return await proxy.approved_destination(url,self.config())
    async def test_evidence_paths_approved_unchanged(self):
        for path in ('/CSnap/5/792_Person_Fallen/10-22-2026/12-02-45-093.jpg',
                     '/CSnap/4/351_ANPR/10-22-2026/FullImgPath/12-02-38-241.jpg',
                     '/CSnap/4/351_ANPR/10-22-2026/PlateImgPath/12-02-38-241.jpg',
                     '/CSnap/4/351%20ANPR/x.jpg'):
            with self.subTest(path=path):
                original,pinned=await self.resolve(self.ORIGIN+path)
                self.assertEqual(original.raw_path.decode(),path);self.assertEqual(pinned.host,'192.168.1.110')
    async def test_other_ports_schemes_hosts_and_ssrf_denied(self):
        for url,address in (('http://192.168.1.110:8801/x.jpg','192.168.1.110'),('http://192.168.1.110/x.jpg','192.168.1.110'),
                            ('https://192.168.1.110:8732/x.jpg','192.168.1.110'),('ftp://192.168.1.110:8732/x.jpg','192.168.1.110'),
                            ('http://192.168.1.157:8732/x.jpg','192.168.1.157'),('http://user:pw@192.168.1.110:8732/x.jpg','192.168.1.110'),
                            ('http://127.0.0.1:8000/healthz','127.0.0.1'),('http://169.254.169.254:8732/latest','169.254.169.254'),
                            ('http://192.168.1.110:8732/x.jpg','10.0.0.5')):
            with self.subTest(url=url),self.assertLogs(proxy.logger,'WARNING') as logs,self.assertRaises(HTTPException) as result:
                await self.resolve(url,address)
            self.assertEqual(result.exception.status_code,403)
            self.assertNotIn('pw',''.join(logs.output));self.assertNotIn('/x.jpg',''.join(logs.output))
    async def upstream(self,status=None,error=None):
        import httpx
        response=SimpleNamespace(status_code=status,aclose=AsyncMock())
        send=AsyncMock(side_effect=error) if error else AsyncMock(return_value=response)
        client=SimpleNamespace(build_request=lambda *a,**k:k,send=send,aclose=AsyncMock())
        with patch.object(proxy,'approved_destination',AsyncMock(return_value=(httpx.URL(self.ORIGIN+'/a.jpg'),httpx.URL('http://192.168.1.110:8732/a.jpg')))),patch.object(proxy.httpx,'AsyncClient',return_value=client):
            with self.assertRaises(HTTPException) as result:await proxy.open_media(self.ORIGIN+'/a.jpg')
        client.aclose.assert_awaited_once()
        return result.exception
    async def test_upstream_failures_mapped_distinctly(self):
        import httpx
        self.assertEqual((await self.upstream(404)).status_code,404)
        for status in (401,403):
            exc=await self.upstream(status);self.assertEqual((exc.status_code,exc.detail),(502,'Media upstream denied access'))
        self.assertEqual((await self.upstream(500)).status_code,502)
        self.assertEqual((await self.upstream(error=httpx.ReadTimeout('t'))).status_code,504)
        self.assertEqual((await self.upstream(error=httpx.ConnectError('c'))).status_code,502)
    async def test_jpeg_evidence_returned_as_reencoded_jpeg(self):
        raw=io.BytesIO();Image.new('RGB',(4,3),(200,10,10)).save(raw,format='JPEG')
        async def chunks():
            yield raw.getvalue()
        client=SimpleNamespace(aclose=AsyncMock())
        response=SimpleNamespace(headers={'content-type':'image/jpeg'},aiter_bytes=chunks,aclose=AsyncMock())
        with patch.object(proxy,'open_media',AsyncMock(return_value=(client,response))):
            result=await proxy.image_response(self.ORIGIN+'/CSnap/4/351_ANPR/10-22-2026/PlateImgPath/a.jpg')
        self.assertEqual(result.media_type,'image/jpeg');self.assertEqual(Image.open(io.BytesIO(result.body)).size,(4,3))
        self.assertEqual(result.headers['x-content-type-options'],'nosniff')

class ImageProxyRouteAuthTests(unittest.TestCase):
    def test_anonymous_and_cross_origin_requests_rejected_before_proxying(self):
        from fastapi.testclient import TestClient
        from app.main import app
        url='/api/vms/image-proxy?url='+'http%3A%2F%2F192.168.1.110%3A8732%2FCSnap%2F4%2Fa.jpg'
        with patch.object(proxy,'open_media',AsyncMock()) as opened:
            client=TestClient(app)
            self.assertEqual(client.get(url).status_code,401)
            self.assertEqual(client.get(url,headers={'Origin':'http://evil.example'}).status_code,401)
            self.assertEqual(client.get(url,cookies={'access_token':'forged'},headers={'Origin':'http://evil.example'}).status_code,403)
        opened.assert_not_awaited()

class RasterTests(unittest.TestCase):
    def test_html_svg_and_fake_image_rejected(self):
        for value in (b'<html>marker</html>',b'<svg/>',b'\xff\xd8not-really-a-jpeg'):
            with self.subTest(value=value),self.assertRaises(HTTPException):proxy.clean_image(value)
    def test_raster_reencoded_and_trailing_content_removed(self):
        raw=io.BytesIO();Image.new('RGB',(2,2)).save(raw,format='PNG')
        clean=proxy.clean_image(raw.getvalue()+b'<script>INERT_MARKER</script>')
        self.assertNotIn(b'INERT_MARKER',clean)
        self.assertEqual(Image.open(io.BytesIO(clean)).format,'JPEG')

if __name__=='__main__':unittest.main()
