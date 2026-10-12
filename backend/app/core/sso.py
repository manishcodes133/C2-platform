"""Single-use, browser-bound SSO transactions and provider verification."""
import asyncio
import base64
import hashlib
import hmac
import json
import secrets
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode
from uuid import UUID

import httpx
import jwt
from fastapi import HTTPException
from redis.exceptions import RedisError

from app.core.security import _get_redis_client

STATE_TTL = 300
STATE_COOKIE = '__Host-c2_sso'


def _redis():
    client = _get_redis_client()
    if client is None:
        raise HTTPException(503, 'Single sign-on is temporarily unavailable')
    return client


def _binding(value):
    return hashlib.sha256(value.encode()).hexdigest()


def new_transaction(provider):
    state, browser = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    data = {'provider': provider, 'binding': _binding(browser),
            'nonce': secrets.token_urlsafe(32), 'verifier': secrets.token_urlsafe(48)}
    try:
        _redis().setex('c2:sso:' + state, STATE_TTL, json.dumps(data))
    except RedisError:
        raise HTTPException(503, 'Single sign-on is temporarily unavailable') from None
    return state, browser, data


def transaction(state, browser, provider, *, consume=False):
    if not state or len(state) > 100 or not browser or len(browser) > 100:
        raise HTTPException(400, 'Sign-in expired or invalid; please start again')
    try:
        client = _redis()
        raw = client.get('c2:sso:' + state)
        data = json.loads(raw) if raw else None
        if (not data or data.get('provider') != provider
                or not hmac.compare_digest(data.get('binding', ''), _binding(browser))):
            raise HTTPException(400, 'Sign-in expired or invalid; please start again')
        used_key = 'c2:sso:used:' + state
        if client.exists(used_key):
            raise HTTPException(400, 'Sign-in already used; please start again')
        # SET NX is atomic across workers. Keep both state and consumption marker
        # short-lived; this works with the deployment's existing c2:* Redis ACL.
        if consume and not client.set(used_key, '1', ex=STATE_TTL, nx=True):
            raise HTTPException(400, 'Sign-in already used; please start again')
        return data
    except RedisError:
        raise HTTPException(503, 'Single sign-on is temporarily unavailable') from None


def entra_authority(config):
    return 'https://login.microsoftonline.com/' + config.ENTRA_TENANT_ID


def entra_authorization_url(config, state, data):
    challenge = base64.urlsafe_b64encode(hashlib.sha256(data['verifier'].encode()).digest()).rstrip(b'=').decode()
    return entra_authority(config) + '/oauth2/v2.0/authorize?' + urlencode({
        'client_id': config.ENTRA_CLIENT_ID, 'response_type': 'code', 'response_mode': 'query',
        'redirect_uri': config.SSO_PUBLIC_API_URL + '/auth/sso/entra/callback',
        'scope': 'openid profile', 'state': state, 'nonce': data['nonce'],
        'code_challenge': challenge, 'code_challenge_method': 'S256',
    })


@lru_cache(maxsize=4)
def _jwks_client(tenant):
    # Fixed Microsoft authority: no token-supplied issuer/JWKS URLs are fetched.
    return jwt.PyJWKClient('https://login.microsoftonline.com/' + tenant + '/discovery/v2.0/keys', timeout=10)


def verify_entra_id_token(token, nonce, config):
    try:
        key = _jwks_client(config.ENTRA_TENANT_ID).get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=['RS256'], audience=config.ENTRA_CLIENT_ID,
                            issuer=entra_authority(config) + '/v2.0', leeway=30,
                            options={'require': ['exp', 'iat', 'nbf', 'iss', 'aud', 'sub', 'nonce', 'tid', 'oid']})
        if (claims['tid'] != config.ENTRA_TENANT_ID or not isinstance(claims['nonce'], str)
                or not hmac.compare_digest(claims['nonce'], nonce)):
            raise ValueError('Invalid tenant/nonce')
        return str(UUID(claims['oid']))
    except (jwt.PyJWTError, ValueError, TypeError, KeyError):
        raise HTTPException(401, 'Microsoft sign-in could not be verified') from None


async def exchange_entra_code(code, data, config):
    if not code or len(code) > 8192:
        raise HTTPException(400, 'Missing or invalid sign-in code')
    try:
        secret = Path(config.ENTRA_CLIENT_SECRET_FILE).read_text().strip()
        if not secret:
            raise OSError('Empty secret')
        async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
            response = await client.post(entra_authority(config) + '/oauth2/v2.0/token', data={
                'client_id': config.ENTRA_CLIENT_ID, 'client_secret': secret,
                'grant_type': 'authorization_code', 'code': code, 'code_verifier': data['verifier'],
                'redirect_uri': config.SSO_PUBLIC_API_URL + '/auth/sso/entra/callback',
            })
            response.raise_for_status()
            token = response.json()['id_token']
    except (httpx.HTTPError, OSError, ValueError, KeyError):
        raise HTTPException(503, 'Microsoft sign-in is temporarily unavailable') from None
    return await asyncio.to_thread(verify_entra_id_token, token, data['nonce'], config)


def verify_windows_ticket(header, config):
    """Accept Kerberos service tickets directly; never trust identity headers."""
    if not header.lower().startswith('negotiate ') or len(header) > 65536:
        raise HTTPException(401, 'Windows sign-in requires Kerberos', headers={'WWW-Authenticate': 'Negotiate'})
    try:
        import gssapi
        incoming = base64.b64decode(header.split(' ', 1)[1], validate=True)
        service = gssapi.Name(config.WINDOWS_SERVICE_PRINCIPAL, name_type=gssapi.NameType.kerberos_principal)
        creds = gssapi.Credentials(name=service, usage='accept', mechs=[gssapi.MechType.kerberos],
                                  store={'keytab': config.WINDOWS_KEYTAB_FILE})
        context = gssapi.SecurityContext(creds=creds, usage='accept')
        outgoing = context.step(incoming)
        # Do not fall back to NTLM or accept a partially authenticated context.
        if not context.complete or context.mech != gssapi.MechType.kerberos:
            raise ValueError('Kerberos authentication incomplete')
        return str(context.initiator_name), base64.b64encode(outgoing).decode() if outgoing else None
    except Exception:
        raise HTTPException(401, 'Windows sign-in failed. Use a domain-connected device with Kerberos enabled.') from None


def linked_user_id(provider, identity, config):
    links = config.ENTRA_USER_OBJECT_IDS if provider == 'entra' else config.WINDOWS_USER_PRINCIPALS
    for user_id, external in links.items():
        if external == identity:
            return UUID(user_id)
    raise HTTPException(403, 'This organization account is not linked to an active C2 user')


def sso_session_key(user, config):
    identity = str(user.id)
    entra = config.ENTRA_USER_OBJECT_IDS.get(identity)
    windows = config.WINDOWS_USER_PRINCIPALS.get(identity)
    if entra is None and windows is None:
        return None
    return json.dumps([config.ENTRA_ENABLED, config.ENTRA_TENANT_ID, config.ENTRA_CLIENT_ID, entra,
                       config.WINDOWS_SSO_ENABLED, config.WINDOWS_SERVICE_PRINCIPAL, windows], separators=(',', ':'))


def validate_sso_session(user, claims, config):
    import time
    provider = claims.get('auth_method')
    if provider not in ('entra', 'windows'):
        return False
    enabled = config.ENTRA_ENABLED if provider == 'entra' else config.WINDOWS_SSO_ENABLED
    links = config.ENTRA_USER_OBJECT_IDS if provider == 'entra' else config.WINDOWS_USER_PRINCIPALS
    issued = claims.get('iat')
    if (not enabled or str(user.id) not in links or not isinstance(issued, (int, float))
            or issued > time.time() + 30 or time.time() - issued >= config.SSO_SESSION_MAX_MINUTES * 60):
        raise HTTPException(401, 'Organization session expired or changed; sign in again')
    return True
