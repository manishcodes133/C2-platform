"""Offline tests: no real directory, database, Redis, or credentials required."""
import asyncio
import ssl
import sys
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID

from app.core import directory_auth as directory

USER_ID = UUID('11111111-1111-4111-8111-111111111111')


def config(**overrides):
    values = dict(LDAP_ENABLED=True, LDAP_HOST='dc.example.test', LDAP_PORT=636,
                  LDAP_USE_STARTTLS=False, LDAP_CA_CERT_FILE=None,
                  LDAP_TIMEOUT_SECONDS=5, LDAP_SESSION_MAX_MINUTES=15,
                  LDAP_USER_DNS={str(USER_ID): 'CN=Alice,OU=People,DC=example,DC=test'},
                  ENTRA_USER_OBJECT_IDS={}, WINDOWS_USER_PRINCIPALS={})
    values.update(overrides)
    return SimpleNamespace(**values)


class DirectoryBindTests(unittest.TestCase):
    def setUp(self):
        self.ldap = MagicMock()
        self.conn = self.ldap.Connection.return_value
        self.conn.bind.return_value = True
        self.ctx = patch.dict(sys.modules, {'ldap3': self.ldap})
        self.ctx.start()
        self.addCleanup(self.ctx.stop)

    def bind(self, password='directory-test-password', **kwargs):
        c = config(**kwargs)
        return directory._bind(directory.directory_dn(USER_ID, c), password, c)

    def test_ldaps_certificate_and_referral_policy(self):
        self.assertTrue(self.bind())
        self.assertEqual(self.ldap.Tls.call_args.kwargs['validate'], ssl.CERT_REQUIRED)
        self.assertTrue(self.ldap.Server.call_args.kwargs['use_ssl'])
        self.assertFalse(self.ldap.Connection.call_args.kwargs['auto_referrals'])
        self.assertTrue(self.ldap.Connection.call_args.kwargs['read_only'])
        self.conn.unbind.assert_called_once()

    def test_empty_and_nul_password_do_not_connect(self):
        self.assertFalse(self.bind(''))
        self.assertFalse(self.bind('bad\x00value'))
        self.ldap.Connection.assert_not_called()

    def test_invalid_credentials_fail_without_exception(self):
        self.conn.bind.return_value = False
        self.conn.result = {'result': 49, 'message': 'sensitive diagnostic'}
        self.assertFalse(self.bind())

    def test_server_failure_is_sanitized_and_connection_closed(self):
        self.conn.bind.side_effect = OSError('sensitive diagnostic')
        with self.assertRaises(directory.DirectoryUnavailable) as failure:
            self.bind()
        self.assertNotIn('sensitive', str(failure.exception))
        self.conn.unbind.assert_called_once()

    def test_noncredential_ldap_error_is_unavailable(self):
        self.conn.bind.return_value = False
        self.conn.result = {'result': 52}
        with self.assertRaises(directory.DirectoryUnavailable):
            self.bind()

    def test_failed_starttls_never_binds(self):
        self.conn.start_tls.return_value = False
        with self.assertRaises(directory.DirectoryUnavailable):
            self.bind(LDAP_USE_STARTTLS=True, LDAP_PORT=389)
        self.conn.bind.assert_not_called()
        self.conn.unbind.assert_called_once()

    def test_starttls_before_bind(self):
        self.conn.start_tls.return_value = True
        self.assertTrue(self.bind(LDAP_USE_STARTTLS=True, LDAP_PORT=389))
        methods = [c[0] for c in self.conn.method_calls]
        self.assertLess(methods.index('start_tls'), methods.index('bind'))

    def test_disabled_linked_user_fails_closed(self):
        with self.assertRaises(directory.DirectoryUnavailable):
            self.bind(LDAP_ENABLED=False)
        self.conn.bind.assert_not_called()

    def test_mapping_uses_uuid_not_username(self):
        self.assertIsNone(directory.directory_dn('alice', config()))
        self.assertIsNotNone(directory.directory_dn(USER_ID, config()))

    def test_async_bind_runs_off_event_loop(self):
        import threading
        main_thread = threading.get_ident()
        with patch.object(directory, '_bind', side_effect=lambda *a: threading.get_ident()) as bind:
            result = asyncio.run(directory.authenticate_directory(USER_ID, 'password', config()))
        self.assertNotEqual(result, main_thread)


class SessionTests(unittest.TestCase):
    def setUp(self):
        from app.core import session_guard
        self.guard = session_guard
        self.user = SimpleNamespace(id=USER_ID, hashed_password='local-hash')
        self.cfg = config(SECRET_KEY='test-only-secret-not-for-deployment')
        self.ctx = patch.object(session_guard, 'settings', self.cfg)
        self.ctx.start()
        self.addCleanup(self.ctx.stop)

    def test_linking_invalidates_old_local_session(self):
        self.assertNotEqual(self.guard.user_auth_stamp(self.user), self.guard.password_stamp('local-hash'))

    def test_remapping_or_disabling_changes_stamp(self):
        before = self.guard.user_auth_stamp(self.user)
        self.cfg.LDAP_ENABLED = False
        self.assertNotEqual(before, self.guard.user_auth_stamp(self.user))

    def test_local_stamp_unchanged(self):
        self.cfg.LDAP_USER_DNS = {}
        self.assertEqual(self.guard.user_auth_stamp(self.user), self.guard.password_stamp('local-hash'))

    def test_directory_session_expiry(self):
        from fastapi import HTTPException
        self.guard.validate_directory_session(self.user, {'iat': time.time()})
        for claims in ({}, {'iat': time.time()-901}):
            with self.assertRaises(HTTPException):
                self.guard.validate_directory_session(self.user, claims)

    def test_directory_token_has_short_lifetime(self):
        from app.core.security import create_access_token
        import jwt
        claims = jwt.decode(create_access_token({'sub': str(USER_ID)}, expires_minutes=15), options={'verify_signature': False})
        self.assertEqual(claims['exp']-claims['iat'], 900)


class RealLdapClientTests(unittest.TestCase):
    def test_library_mock_directory_accepts_only_correct_password(self):
        import ldap3
        dn = config().LDAP_USER_DNS[str(USER_ID)]
        real_connection = ldap3.Connection
        server = ldap3.Server('dc.example.test', get_info=ldap3.NONE)

        def connection_factory(_server, **kwargs):
            conn = real_connection(server, client_strategy=ldap3.MOCK_SYNC, **kwargs)
            conn.strategy.add_entry(dn, {'objectClass': ['person'], 'cn': 'Alice',
                                        'sn': 'Test', 'userPassword': 'test-password'})
            return conn

        # Actual ldap3 mock strategy exercises bind result codes, with no socket.
        with patch.object(ldap3, 'Connection', side_effect=connection_factory):
            self.assertTrue(directory._bind(dn, 'test-password', config()))
            self.assertFalse(directory._bind(dn, 'wrong-password', config()))


class SettingsTests(unittest.TestCase):
    def settings(self, **kwargs):
        from app.config import Settings
        return Settings(_env_file=None, SECRET_KEY='offline-test-secret',
                        DATABASE_URL='postgresql+asyncpg://test:test@localhost/test',
                        ENVIRONMENT='development', **kwargs)

    def test_disabled_by_default(self):
        self.assertFalse(self.settings().LDAP_ENABLED)

    def test_enabled_requires_host_and_mapping(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):
            self.settings(LDAP_ENABLED=True)

    def test_invalid_user_uuid_rejected(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):
            self.settings(LDAP_USER_DNS={'alice': 'CN=Alice,DC=example,DC=test'})

    def test_host_cannot_be_plaintext_url(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):
            self.settings(LDAP_HOST='ldap://dc.example.test')

    def test_duplicate_identity_rejected(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):
            self.settings(LDAP_USER_DNS={str(USER_ID): 'CN=Alice',
                          '22222222-2222-4222-8222-222222222222': 'cn=alice'})


class LoginTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # Load only this route module; routers/__init__.py imports device runtimes.
        import importlib.util
        from pathlib import Path
        import app
        name = 'app.directory_auth_test_routes'
        if name not in sys.modules:
            spec = importlib.util.spec_from_file_location(name, Path(app.__path__[0]) / 'routers/auth_router.py')
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            spec.loader.exec_module(module)
        auth_router = sys.modules[name]
        self.auth = auth_router
        self.user = SimpleNamespace(id=USER_ID, username='alice', email='alice@example.test',
                                    is_active=True, hashed_password='local-hash', is_mobile_user=False)
        self.db = AsyncMock()
        result = MagicMock()
        result.scalar_one_or_none.return_value = self.user
        self.db.execute.return_value = result
        self.patches = [
            patch.object(auth_router, 'settings', config()),
            patch.object(auth_router, 'select', MagicMock()),
            patch.object(auth_router, 'selectinload', MagicMock()),
            patch.object(auth_router, '_build_login_response', AsyncMock(return_value=SimpleNamespace(token=None))),
            patch.object(auth_router, 'verify_password', return_value=True),
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)
        auth_router._FAILED_LOGIN_ATTEMPTS.clear()

    async def login(self):
        from fastapi import Response
        # Unwrap only the rate-limit decorator; execute the real route body.
        return await self.auth.login.__wrapped__(None, Response(),
            SimpleNamespace(username='alice', password='directory-password', imei_number=None), self.db)

    async def test_directory_success_does_not_use_local_hash(self):
        with patch.object(self.auth, 'authenticate_directory', AsyncMock(return_value=True)):
            await self.login()
        self.auth.verify_password.assert_not_called()

    async def test_bad_directory_password_never_falls_back(self):
        from fastapi import HTTPException
        with patch.object(self.auth, 'authenticate_directory', AsyncMock(return_value=False)):
            with self.assertRaises(HTTPException) as error:
                await self.login()
        self.assertEqual(error.exception.status_code, 401)
        self.auth.verify_password.assert_not_called()

    async def test_outage_never_falls_back(self):
        from fastapi import HTTPException
        with patch.object(self.auth, 'authenticate_directory', AsyncMock(side_effect=directory.DirectoryUnavailable())):
            with self.assertRaises(HTTPException) as error:
                await self.login()
        self.assertEqual(error.exception.status_code, 503)
        self.auth.verify_password.assert_not_called()

    async def test_unlinked_local_login_unchanged(self):
        self.auth.settings.LDAP_USER_DNS = {}
        with patch.object(self.auth, 'authenticate_directory', AsyncMock()) as ldap:
            await self.login()
        ldap.assert_not_called()
        self.auth.verify_password.assert_called_once()

    async def test_inactive_account_never_contacts_directory(self):
        from fastapi import HTTPException
        self.user.is_active = False
        with patch.object(self.auth, 'authenticate_directory', AsyncMock()) as ldap:
            with self.assertRaises(HTTPException):
                await self.login()
        ldap.assert_not_called()

    async def test_directory_change_password_blocked(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as error:
            await self.auth.change_password(SimpleNamespace(), {'sub': str(USER_ID)}, self.db)
        self.assertEqual(error.exception.status_code, 400)
        self.db.commit.assert_not_called()

    async def test_directory_password_recovery_sends_nothing(self):
        with patch.object(self.auth, 'require_recovery_delivery'), patch.object(
                self.auth, 'deliver_reset_token', AsyncMock()) as deliver:
            result = await self.auth.request_password_reset.__wrapped__(
                None, SimpleNamespace(identifier='alice'), self.db)
        self.assertIn('If the account exists', result['message'])
        deliver.assert_not_called()
        self.db.commit.assert_not_called()

    async def test_old_reset_token_cannot_change_linked_account_password(self):
        from datetime import datetime, timedelta, timezone
        from fastapi import HTTPException
        reset_token = SimpleNamespace(used_at=None, expires_at=datetime.now(timezone.utc)+timedelta(minutes=5),
                                      user=self.user)
        self.db.execute.return_value.scalar_one_or_none.return_value = reset_token
        with self.assertRaises(HTTPException) as error:
            await self.auth.confirm_password_reset.__wrapped__(None,
                SimpleNamespace(new_password='New-test-password-2026!', token='test-reset-token'), self.db)
        self.assertEqual(error.exception.status_code, 400)
        self.db.commit.assert_not_called()


if __name__ == '__main__':
    unittest.main()
