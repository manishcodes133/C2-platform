"""Fail-closed media proxy: configured origins, pinned IPs, TLS, bounded content."""
import asyncio
import ipaddress
import io
import logging
import socket
import ssl
import warnings

import httpx
from fastapi import HTTPException
from fastapi.responses import Response, StreamingResponse
from PIL import Image, UnidentifiedImageError
from app.config import settings

logger = logging.getLogger(__name__)

SAFE_HEADERS = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; sandbox; frame-ancestors 'none'",
                'X-Frame-Options': 'DENY'}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_VIDEO_BYTES = 1024 * 1024 * 1024

def origin(url):
    return (url.scheme, url.host, url.port or (443 if url.scheme == 'https' else 80))

async def approved_destination(value, config=settings):
    url = None
    try:
        if any(ord(c) < 32 for c in value) or '\\' in value:
            raise ValueError()
        url = httpx.URL(value)
        if url.scheme not in ('http', 'https') or not url.host or url.userinfo or url.fragment:
            raise ValueError()
        permitted = {origin(httpx.URL(item)) for item in config.VMS_PROXY_ALLOWED_ORIGINS}
        if origin(url) not in permitted:
            raise ValueError()
        pins = {ipaddress.ip_address(item) for item in config.VMS_PROXY_ALLOWED_IPS}
        addresses = await asyncio.get_running_loop().getaddrinfo(url.host, url.port or (443 if url.scheme == 'https' else 80), type=socket.SOCK_STREAM)
        resolved = {ipaddress.ip_address(row[4][0]) for row in addresses}
        if not resolved or not resolved <= pins:
            raise ValueError()
        if any(ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified for ip in resolved):
            raise ValueError()
        # Connect to the checked literal address, so DNS cannot change after validation.
        return url, url.copy_with(host=str(sorted(resolved, key=str)[0]))
    except (ValueError, httpx.InvalidURL, OSError):
        # Origin only: paths, queries and userinfo may carry evidence identifiers or credentials.
        where = f'{url.scheme}://{url.host}:{url.port or "default"}' if url is not None and url.host else 'unparseable URL'
        logger.warning('Media proxy denied destination %s (not in VMS_PROXY_ALLOWED_ORIGINS/IPS or unsafe)', where)
        raise HTTPException(403, 'Media destination is not approved') from None

async def open_media(value, *, range_header=None):
    original, pinned = await approved_destination(value)
    try:
        tls = ssl.create_default_context(cafile=settings.VMS_PROXY_CA_CERT_FILE)
    except (OSError, ssl.SSLError):
        raise HTTPException(503, 'Media certificate trust is not configured') from None
    headers={'Host': original.netloc.decode('ascii')}
    if range_header:
        import re
        if not re.fullmatch(r'bytes=(?:\d+-\d*|-\d+)', range_header):
            raise HTTPException(400, 'A single byte range is required')
        headers['Range'] = range_header
    client=httpx.AsyncClient(verify=tls, follow_redirects=False, trust_env=False,
                             timeout=httpx.Timeout(30, connect=5))
    try:
        request=client.build_request('GET', pinned, headers=headers,
                                     extensions={'sni_hostname': original.host})
        response=await client.send(request, stream=True)
        if response.status_code not in (200, 206):
            status=response.status_code
            await response.aclose()
            logger.warning('Media upstream %s returned HTTP %s', original.host, status)
            if status == 404:
                raise HTTPException(404, 'Media not found on upstream server')
            if status in (401, 403):
                raise HTTPException(502, 'Media upstream denied access')
            raise HTTPException(502, 'Media upstream rejected the request or redirected')
        return client,response
    except BaseException as exc:
        await client.aclose()
        if isinstance(exc, httpx.TimeoutException):
            logger.warning('Media upstream %s timed out', original.host)
            raise HTTPException(504, 'Media upstream timed out') from None
        if isinstance(exc, httpx.HTTPError):
            logger.warning('Media upstream %s unavailable: %s', original.host, type(exc).__name__)
            raise HTTPException(502, 'Media upstream unavailable') from None
        raise

def clean_image(data):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if image.format not in ('JPEG','PNG','WEBP') or image.width * image.height > 20_000_000:
                    raise ValueError()
                image.load()
                # Re-encode raster pixels, dropping all upstream metadata/active content.
                output=io.BytesIO()
                image.convert('RGB').save(output, format='JPEG', quality=90)
                return output.getvalue()
    except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise HTTPException(415, 'Upstream content is not a supported raster image') from None

async def image_response(url):
    client,response=await open_media(url)
    try:
        if response.headers.get('content-type','').split(';')[0].strip().lower() not in ('image/jpeg','image/png','image/webp'):
            raise HTTPException(415, 'Upstream content is not a supported raster image')
        data=bytearray()
        async for chunk in response.aiter_bytes():
            data.extend(chunk)
            if len(data)>MAX_IMAGE_BYTES:
                raise HTTPException(413, 'Upstream image is too large')
        clean=await asyncio.to_thread(clean_image, bytes(data))
        return Response(clean,media_type='image/jpeg',headers=SAFE_HEADERS)
    finally:
        await response.aclose(); await client.aclose()

async def video_response(url, *, range_header=None, download=False):
    client,response=await open_media(url,range_header=range_header)
    content_type=response.headers.get('content-type','').split(';')[0].strip().lower()
    if content_type not in ('video/mp4','video/mp2t','video/webm','video/x-msvideo','application/octet-stream'):
        await response.aclose();await client.aclose()
        raise HTTPException(415,'Upstream content is not a supported video')
    headers=dict(SAFE_HEADERS)
    headers['Accept-Ranges']='bytes'
    if download or content_type=='application/octet-stream':
        headers['Content-Disposition']='attachment; filename="video-export.bin"'
    if 'content-range' in response.headers:
        headers['Content-Range']=response.headers['content-range']
    async def body():
        total=0
        try:
            async for chunk in response.aiter_bytes(65536):
                total+=len(chunk)
                if total>MAX_VIDEO_BYTES:
                    break
                yield chunk
        finally:
            await response.aclose();await client.aclose()
    return StreamingResponse(body(),status_code=response.status_code,media_type=content_type,headers=headers)
