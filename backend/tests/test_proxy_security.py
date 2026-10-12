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
