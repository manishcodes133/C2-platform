"""No live database is modified by these tests."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core import database_configuration as store
from app.deps import get_current_user_claims
from app.routers import database_configuration_router as routes
from app.licensing.enforcement import LicenseMiddleware

VALUES = dict(host='localhost', port=5432, database='test_db', username='test_user',
              password='secret:@/password', sslmode='require')


class DatabaseConfigurationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name)
        environment = patch.dict(os.environ, C2_DATABASE_CONFIG_DIR=directory.name)
        environment.start()
        self.addCleanup(environment.stop)

    def test_encrypted_storage_and_startup_urls(self):
        secret = 's' * 32
        store.write_saved(secret, VALUES)
        self.assertNotIn(VALUES['password'].encode(), store.config_path().read_bytes())
        self.assertEqual(store.read_saved(secret), VALUES)
        settings = SimpleNamespace(SECRET_KEY=secret)
        store.apply_saved(settings)
        self.assertEqual(store.make_url(settings.DATABASE_URL).password, VALUES['password'])
        self.assertEqual(store.make_url(settings.SYNC_DATABASE_URL).query['sslmode'], 'require')
        with self.assertRaises(Exception):
            store.read_saved('different-key' * 4)

    def test_credential_is_preserved_only_for_same_destination(self):
        with patch.object(routes, 'selected', return_value=VALUES):
            payload = routes.Connection(**{k: v for k, v in VALUES.items() if k != 'password'})
            self.assertEqual(routes.resolve(payload)['password'], VALUES['password'])
            payload.host = 'another-host'
            with self.assertRaises(HTTPException):
                routes.resolve(payload)

    def client(self, role):
        app = FastAPI()
        app.include_router(routes.router)
        app.dependency_overrides[get_current_user_claims] = lambda: {'sub': 'test-admin', 'role': role}
        return TestClient(app)

    def test_every_endpoint_rejects_non_admin(self):
        client = self.client('OPERATOR')
        for method, path in [('GET', ''), ('PUT', ''), ('POST', '/test'), ('POST', '/backup'), ('POST', '/restore')]:
            with self.subTest(path=path, method=method):
                self.assertEqual(client.request(method, '/database-configuration' + path).status_code, 403)

    def test_view_never_exposes_password(self):
        with patch.object(routes, 'selected', return_value=VALUES):
            result = self.client('ADMIN').get('/database-configuration')
        self.assertEqual(result.status_code, 200)
        self.assertNotIn(VALUES['password'], json.dumps(result.json()))
        self.assertEqual(result.headers['cache-control'], 'no-store')

    def test_restore_requires_confirmation_and_custom_archive(self):
        client = self.client('ADMIN')
        with patch.object(routes, 'selected', return_value=VALUES), patch.object(routes, 'run_archive') as run:
            for confirmation, data in [('wrong-db', b'PGDMPdata'), ('test_db', b'DROP DATABASE test_db'), ('test_db', b'')]:
                response = client.post('/database-configuration/restore', data={'confirmation': confirmation},
                                       files={'archive': ('backup.dump', data)})
                self.assertEqual(response.status_code, 422)
            run.assert_not_called()

    def test_restore_uses_atomic_transaction_and_removes_upload(self):
        with patch.object(routes, 'selected', return_value=VALUES), patch.object(routes, 'run_archive') as run:
            response = self.client('ADMIN').post('/database-configuration/restore',
                        data={'confirmation': 'test_db'}, files={'archive': ('backup.dump', b'PGDMPtest')})
        self.assertEqual(response.status_code, 200)
        args = run.call_args.args[2]
        self.assertIn('--single-transaction', args)
        self.assertIn('--exit-on-error', args)
        self.assertFalse(Path(args[-1]).exists())

    def test_invalid_request_does_not_echo_password(self):
        response = self.client('ADMIN').post('/database-configuration/test', json={**VALUES, 'port': 'secret-invalid'})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn('secret-invalid', response.text)

    def test_archive_credentials_are_not_command_arguments(self):
        guard = MagicMock()
        guard.cursor.return_value.__enter__.return_value.fetchone.return_value = (True,)
        with patch.object(routes, 'connect', return_value=guard), patch.object(routes.shutil, 'which', return_value='pg_dump'), \
                patch.object(routes.subprocess, 'run', return_value=SimpleNamespace(returncode=0)) as run:
            routes.run_archive('pg_dump', VALUES, ['--format=custom'])
        self.assertNotIn(VALUES['password'], ' '.join(run.call_args.args[0]))
        self.assertEqual(run.call_args.kwargs['env']['PGPASSWORD'], VALUES['password'])
        self.assertEqual(run.call_args.kwargs['timeout'], 900)
        guard.close.assert_called_once()

    def test_concurrent_maintenance_is_rejected(self):
        guard = MagicMock()
        guard.cursor.return_value.__enter__.return_value.fetchone.return_value = (False,)
        with patch.object(routes, 'connect', return_value=guard), patch.object(routes.shutil, 'which', return_value='pg_dump'), \
                patch.object(routes.subprocess, 'run') as run:
            with self.assertRaises(HTTPException) as caught:
                routes.run_archive('pg_dump', VALUES, [])
        self.assertEqual(caught.exception.status_code, 409)
        run.assert_not_called()
        guard.close.assert_called_once()


class DatabaseLicenseExemptionTests(unittest.IsolatedAsyncioTestCase):
    async def test_database_operations_do_not_check_license(self):
        for method, path in [('GET', ''), ('PUT', ''), ('POST', '/test'), ('POST', '/backup'), ('POST', '/restore')]:
            app = AsyncMock()
            middleware = LicenseMiddleware(app, None)
            middleware.check = AsyncMock(side_effect=AssertionError('License must not be checked'))
            await middleware({'type': 'http', 'method': method, 'path': '/database-configuration' + path}, AsyncMock(), AsyncMock())
            app.assert_awaited_once()
            middleware.check.assert_not_awaited()

    async def test_exemption_does_not_cover_other_routes(self):
        for path in ['/users', '/database-configuration/other', '/database-configuration-other']:
            middleware = LicenseMiddleware(AsyncMock(), None)
            middleware.check = AsyncMock(side_effect=RuntimeError('license check reached'))
            with self.assertRaisesRegex(RuntimeError, 'license check reached'):
                await middleware({'type': 'http', 'method': 'GET', 'path': path}, AsyncMock(), AsyncMock())
            middleware.check.assert_awaited_once()


if __name__ == '__main__':
    unittest.main()
