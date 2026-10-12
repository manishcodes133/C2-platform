"""Authorize every location write against C2; no cached or offline fallback."""
import asyncio
import json
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from typing import Annotated
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .config import settings

security = HTTPBearer()

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def introspect(token):
    url = settings.C2_AUTHORIZATION_URL
    parsed = urlsplit(url)
    if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.scheme not in ('http', 'https'):
        raise HTTPException(503, 'Invalid authorization configuration')
    if settings.ENVIRONMENT.lower() != 'development' and parsed.scheme != 'https':
        raise HTTPException(503, 'Secure authorization transport required')
    request = Request(url, data=b'', method='POST', headers={'Authorization': 'Bearer ' + token})
    try:
        with build_opener(NoRedirect).open(request, timeout=3) as response:
            # Redirects must never silently change the authorization authority.
            if response.geturl() != url or response.status != 200:
                raise HTTPException(503, 'Authorization unavailable')
            result = json.loads(response.read(4096))
    except HTTPError as exc:
        raise HTTPException(exc.code if exc.code in (401,403) else 503, 'Tracking authorization denied') from None
    except (URLError, TimeoutError, ValueError, OSError):
        raise HTTPException(503, 'Authorization unavailable') from None
    if result.get('authorized') is not True or not isinstance(result.get('sub'), str):
        raise HTTPException(503, 'Invalid authorization response')
    return result


async def get_current_user(credentials: Annotated[HTTPAuthorizationCredentials, Depends(security)]):
    return await asyncio.to_thread(introspect, credentials.credentials)
