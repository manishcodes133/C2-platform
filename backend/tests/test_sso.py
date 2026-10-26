import base64
import asyncio
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.config import settings
from app.core import sso
from app.core.sso_config import validate_sso_config
from app.core.access_gate import AccessGate
from app.routers import sso_router
import app.modules.vms.models  # Register cross-module ORM relationships, as app startup does.


class RedisDouble:
    def __init__(self):
        self.values = {}

    def setex(self, key, ttl, value):
        self.values[key] = value

    def get(self, key):
        return self.values.get(key)

    def exists(self, key):
        return key in self.values

    def set(self, key, value, *, ex, nx):
        if nx and key in self.values:
            return False
        self.values[key] = value
        return True


def config(**updates):
    values = dict(ENTRA_ENABLED=False, WINDOWS_SSO_ENABLED=False,
                  ENTRA_TENANT_ID=str(uuid4()), ENTRA_CLIENT_ID=str(uuid4()),
                  ENTRA_USER_OBJECT_IDS={}, WINDOWS_USER_PRINCIPALS={},
                  SSO_PUBLIC_API_URL='https://c2.example.test:8443',
                  SSO_FRONTEND_URL='https://c2.example.test:3443',
                  BACKEND_CORS_ORIGINS=['https://c2.example.test:3443'],
                  WINDOWS_SERVICE_PRINCIPAL='HTTP/c2.example.test@EXAMPLE.TEST')
    values.update(updates)
    return settings.model_copy(update=values)


class TransactionTests(unittest.TestCase):
    def setUp(self):
        self.redis = RedisDouble()
        self.mock = patch.object(sso, '_get_redis_client', return_value=self.redis)
        self.mock.start(); self.addCleanup(self.mock.stop)

    def test_browser_binding_provider_and_single_use(self):
        state, cookie, data = sso.new_transaction('entra')
        for browser, provider in [('attacker', 'entra'), (cookie, 'windows')]:
            with self.assertRaises(HTTPException):
                sso.transaction(state, browser, provider, consume=True)
        self.assertEqual(sso.transaction(state, cookie, 'entra', consume=True), data)
        with self.assertRaises(HTTPException):
            sso.transaction(state, cookie, 'entra', consume=True)

    def test_expired_state_and_redis_failure_deny_login(self):
        with self.assertRaises(HTTPException):
            sso.transaction('expired', 'cookie', 'entra')
        with patch.object(sso, '_get_redis_client', return_value=None), self.assertRaises(HTTPException) as caught:
            sso.new_transaction('windows')
        self.assertEqual(caught.exception.status_code, 503)

    def test_authorization_request_has_pkce_nonce_and_fixed_callback(self):
        state, _, data = sso.new_transaction('entra')
        cfg = config()
        query = parse_qs(urlsplit(sso.entra_authorization_url(cfg, state, data)).query)
        self.assertEqual(query['code_challenge_method'], ['S256'])
        self.assertEqual(query['nonce'], [data['nonce']])
        self.assertEqual(query['state'], [state])
        self.assertNotIn(data['verifier'], str(query))
        self.assertEqual(query['redirect_uri'], [cfg.SSO_PUBLIC_API_URL + '/auth/sso/entra/callback'])


class EntraTokenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def setUp(self):
        self.cfg = config()
        self.oid = str(uuid4())
        self.claims = dict(iss=sso.entra_authority(self.cfg) + '/v2.0', aud=self.cfg.ENTRA_CLIENT_ID,
                           tid=self.cfg.ENTRA_TENANT_ID, oid=self.oid, sub='subject', nonce='expected',
                           iat=int(time.time()), nbf=int(time.time()) - 1, exp=int(time.time()) + 300)
        self.mock = patch.object(sso, '_jwks_client', return_value=SimpleNamespace(
            get_signing_key_from_jwt=lambda token: SimpleNamespace(key=self.key.public_key())))
        self.mock.start(); self.addCleanup(self.mock.stop)

    def signed(self, claims):
        return jwt.encode(claims, self.key, algorithm='RS256')

    def test_verified_identity_uses_object_id(self):
        self.assertEqual(sso.verify_entra_id_token(self.signed(self.claims), 'expected', self.cfg), self.oid)

    def test_wrong_tenant_audience_issuer_nonce_expiry_and_signature_rejected(self):
        for field, value in [('tid', str(uuid4())), ('aud', str(uuid4())), ('iss', 'https://attacker.invalid'),
                             ('nonce', 'wrong'), ('exp', 1), ('oid', 'not-a-uuid')]:
            with self.subTest(field=field), self.assertRaises(HTTPException):
                sso.verify_entra_id_token(self.signed({**self.claims, field: value}), 'expected', self.cfg)
        for field in ('nonce', 'exp', 'sub'):
            claims = self.claims.copy(); del claims[field]
            with self.assertRaises(HTTPException):
                sso.verify_entra_id_token(self.signed(claims), 'expected', self.cfg)
        other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        with self.assertRaises(HTTPException):
            sso.verify_entra_id_token(jwt.encode(self.claims, other_key, algorithm='RS256'), 'expected', self.cfg)

    def test_identity_requires_explicit_link_and_session_revokes_on_disable(self):
        user_id = str(uuid4())
        self.cfg.ENTRA_USER_OBJECT_IDS = {user_id: self.oid}
        self.assertEqual(str(sso.linked_user_id('entra', self.oid, self.cfg)), user_id)
        with self.assertRaises(HTTPException):
            sso.linked_user_id('entra', 'someone@example.test', self.cfg)
        user = SimpleNamespace(id=user_id)
        claims = {'auth_method': 'entra', 'iat': time.time()}
        with self.assertRaises(HTTPException):
            sso.validate_sso_session(user, claims, self.cfg)
        self.cfg.ENTRA_ENABLED = True
        self.assertTrue(sso.validate_sso_session(user, claims, self.cfg))
        claims['iat'] = time.time() - 4000
        with self.assertRaises(HTTPException):
            sso.validate_sso_session(user, claims, self.cfg)

    def test_relinking_and_disabling_change_session_stamp(self):
        user = SimpleNamespace(id=str(uuid4()))
        self.cfg.ENTRA_USER_OBJECT_IDS = {user.id: self.oid}
        self.cfg.ENTRA_ENABLED = True
        before = sso.sso_session_key(user, self.cfg)
        self.cfg.ENTRA_USER_OBJECT_IDS[user.id] = str(uuid4())
        self.assertNotEqual(sso.sso_session_key(user, self.cfg), before)
        before = sso.sso_session_key(user, self.cfg)
        self.cfg.ENTRA_ENABLED = False
        self.assertNotEqual(sso.sso_session_key(user, self.cfg), before)


class ConfigurationTests(unittest.TestCase):
    def test_duplicate_links_and_insecure_origins_rejected(self):
        oid = str(uuid4())
        for cfg in [config(ENTRA_USER_OBJECT_IDS={str(uuid4()): oid, str(uuid4()): oid}),
                    config(SSO_PUBLIC_API_URL='http://c2.example.test'),
                    config(SSO_FRONTEND_URL='https://c2.example.test/path'),
                    config(WINDOWS_USER_PRINCIPALS={str(uuid4()): 'bare-user'}),
                    config(ENTRA_TENANT_ID='common')]:
            with self.subTest(cfg=type(cfg).__name__), self.assertRaises(ValueError):
                validate_sso_config(cfg)

    def test_enabled_provider_requires_credentials(self):
        cfg = config(ENTRA_ENABLED=True, REDIS_URL='redis://127.0.0.1/0', ACCESS_TOKEN_COOKIE_SECURE=True)
        with self.assertRaises(ValueError):
            validate_sso_config(cfg)


class SsoRouteTests(unittest.TestCase):
    def setUp(self):
        self.cfg = config()
        self.redis = RedisDouble()
        self.patches = [patch.object(sso_router, 'settings', self.cfg),
                        patch('app.core.access_gate.settings', self.cfg),
                        patch.object(sso, '_get_redis_client', return_value=self.redis)]
        for p in self.patches:
            p.start(); self.addCleanup(p.stop)
        self.app = FastAPI()
        self.app.include_router(sso_router.router)
        self.app.add_middleware(AccessGate, owner=self.app)
        self.app.dependency_overrides[sso_router.get_db] = lambda: None
        self.client = TestClient(self.app, base_url=self.cfg.SSO_PUBLIC_API_URL, follow_redirects=False)
        self.addCleanup(self.client.close)

    def test_disabled_providers_never_start_or_expose_secrets(self):
        response = self.client.get('/auth/providers')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('client_secret', response.text)
        self.assertNotIn('TENANT', response.text)
        for provider in ('entra', 'windows'):
            self.assertEqual(self.client.get('/auth/sso/' + provider + '/start').status_code, 503)
        self.assertEqual(self.client.get('/auth/sso/attacker/start').status_code, 401)

    def test_unknown_origins_rejected(self):
        self.assertEqual(self.client.get('/auth/providers', headers={'Origin': 'https://attacker.invalid'}).status_code, 403)

    def test_entra_callback_consumes_state_and_never_returns_tokens_in_url(self):
        self.cfg.ENTRA_ENABLED = True
        start = self.client.get('/auth/sso/entra/start')
        self.assertEqual(start.status_code, 303)
        cookie = start.headers['set-cookie']
        self.assertIn('HttpOnly', cookie); self.assertIn('Secure', cookie); self.assertIn('SameSite=lax', cookie)
        state = parse_qs(urlsplit(start.headers['location']).query)['state'][0]
        with patch.object(sso_router, 'exchange_entra_code', AsyncMock(return_value='identity')) as exchange, \
             patch.object(sso_router, 'finish', AsyncMock(return_value=sso_router.redirect(self.cfg.SSO_FRONTEND_URL + '/login?sso=complete'))):
            response = self.client.get('/auth/sso/entra/callback', params={'state': state, 'code': 'private-code'})
            self.assertEqual(response.status_code, 303)
            self.assertNotIn('private-code', response.headers['location'])
            self.assertEqual(exchange.await_count, 1)
            self.assertEqual(self.client.get('/auth/sso/entra/callback', params={'state': state, 'code': 'private-code'}).status_code, 400)
            self.assertEqual(exchange.await_count, 1)

    def test_windows_challenges_without_consuming_state_and_ignores_identity_headers(self):
        self.cfg.WINDOWS_SSO_ENABLED = True
        start = self.client.get('/auth/sso/windows/start')
        path = start.headers['location']
        response = self.client.get(path, headers={'X-Remote-User': 'Administrator@EXAMPLE.TEST'})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.headers['www-authenticate'], 'Negotiate')
        self.assertEqual(len(self.redis.values), 1)
        with patch.object(sso_router, 'verify_windows_ticket', return_value=('alice@EXAMPLE.TEST', 'reply')) as verify, \
             patch.object(sso_router, 'finish', AsyncMock(return_value=sso_router.redirect(self.cfg.SSO_FRONTEND_URL + '/login?sso=complete'))):
            response = self.client.get(path, headers={'Authorization': 'Negotiate dGlja2V0'})
            self.assertEqual(response.status_code, 303)
            self.assertEqual(response.headers['www-authenticate'], 'Negotiate reply')
            verify.assert_called_once()
            self.assertEqual(self.client.get(path).status_code, 400)


class WindowsTicketTests(unittest.TestCase):
    def test_invalid_and_non_kerberos_tickets_rejected(self):
        for value in ('Bearer anything', 'Negotiate !!!', 'Negotiate ' + base64.b64encode(b'NTLMSSP\x00').decode()):
            with self.assertRaises(HTTPException):
                sso.verify_windows_ticket(value, config(WINDOWS_KEYTAB_FILE='/does-not-exist'))

    def test_only_completed_kerberos_contexts_produce_an_identity(self):
        context = SimpleNamespace(complete=True, mech='kerberos', initiator_name='alice@EXAMPLE.TEST', step=lambda token: b'reply')
        library = SimpleNamespace(Name=Mock(), Credentials=Mock(), SecurityContext=Mock(return_value=context),
                                  NameType=SimpleNamespace(kerberos_principal='principal'),
                                  MechType=SimpleNamespace(kerberos='kerberos'))
        with patch.dict('sys.modules', {'gssapi': library}):
            self.assertEqual(sso.verify_windows_ticket('Negotiate dGlja2V0', config()),
                             ('alice@EXAMPLE.TEST', base64.b64encode(b'reply').decode()))
            context.complete = False
            with self.assertRaises(HTTPException):
                sso.verify_windows_ticket('Negotiate dGlja2V0', config())
            context.complete = True
            context.mech = 'ntlm'
            with self.assertRaises(HTTPException):
                sso.verify_windows_ticket('Negotiate dGlja2V0', config())


class AccountCompletionTests(unittest.TestCase):
    def test_unlinked_inactive_and_mobile_accounts_cannot_start_sessions(self):
        user_id, external = str(uuid4()), str(uuid4())
        cfg = config(ENTRA_USER_OBJECT_IDS={user_id: external})
        db = SimpleNamespace(execute=AsyncMock())
        with patch.object(sso_router, 'settings', cfg), patch.object(sso_router, '_build_login_response', AsyncMock()) as build:
            with self.assertRaises(HTTPException):
                asyncio.run(sso_router.finish('entra', str(uuid4()), db))
            db.execute.assert_not_awaited()
            for user in (None, SimpleNamespace(is_active=False), SimpleNamespace(is_active=True, is_mobile_user=True)):
                db.execute.return_value = SimpleNamespace(scalar_one_or_none=lambda: user)
                with self.assertRaises(HTTPException):
                    asyncio.run(sso_router.finish('entra', external, db))
            build.assert_not_awaited()

    def test_active_linked_user_receives_cookie_session_and_fixed_return_url(self):
        user_id, external = str(uuid4()), str(uuid4())
        cfg = config(ENTRA_USER_OBJECT_IDS={user_id: external})
        user = SimpleNamespace(id=user_id, is_active=True, is_mobile_user=False)
        db = SimpleNamespace(execute=AsyncMock(return_value=SimpleNamespace(scalar_one_or_none=lambda: user)))
        with patch.object(sso_router, 'settings', cfg), \
             patch.object(sso_router, '_build_login_response', AsyncMock(return_value=SimpleNamespace(token='private-session-token'))) as build:
            response = asyncio.run(sso_router.finish('entra', external, db))
            build.assert_awaited_once_with(user, db, auth_method='entra')
            self.assertEqual(response.headers['location'], cfg.SSO_FRONTEND_URL + '/login?sso=complete')
            self.assertNotIn('private-session-token', response.headers['location'])
            self.assertIn('HttpOnly', str(response.headers.getlist('set-cookie')))


if __name__ == '__main__':
    unittest.main()
