import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core import auth_configuration as store
from app.core.access_gate import AccessGate
from app.deps import get_current_user_claims
from app.routers import auth_configuration_router as routes


class ConfigurationStorageTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.environment = patch.dict(os.environ, {'C2_AUTH_CONFIG_DIR': self.directory.name})
        self.environment.start(); self.addCleanup(self.environment.stop)
        store._cache = None

    def update(self, **changes):
        view = store.configuration_view()
        values = {**view['values'], **changes}
        return store.ConfigurationUpdate(revision=view['revision'], values=values)

    def test_save_encrypts_credentials_and_reload_applies_values(self):
        update = self.update(LDAP_HOST='dc.example.test')
        update.client_secret = 'offline-client-secret-value'
        result = store.save_configuration(update, 'test-admin')
        raw = (Path(self.directory.name) / 'settings.enc').read_bytes()
        self.assertNotIn(b'offline-client-secret-value', raw)
        self.assertNotIn(b'dc.example.test', raw)
        self.assertNotIn('offline-client-secret-value', json.dumps(result))
        self.assertTrue(result['credentials']['client_secret'])
        store._cache = None
        self.assertEqual(store.effective_settings().LDAP_HOST, 'dc.example.test')
        self.assertEqual(Path(store.effective_settings().ENTRA_CLIENT_SECRET_FILE).read_text(), 'offline-client-secret-value')

    def test_omitted_secret_is_preserved_and_explicit_removal_is_applied(self):
        update = self.update(); update.client_secret = 'test-secret'
        store.save_configuration(update, 'admin')
        result = store.save_configuration(self.update(LDAP_PORT=389), 'admin')
        self.assertTrue(result['credentials']['client_secret'])
        update = self.update(); update.clear_credentials = ['client_secret']
        result = store.save_configuration(update, 'admin')
        self.assertFalse(result['credentials']['client_secret'])

    def test_stale_save_cannot_overwrite_new_settings(self):
        first, stale = self.update(LDAP_PORT=389), self.update(LDAP_PORT=123)
        store.save_configuration(first, 'admin')
        with self.assertRaises(HTTPException) as error:
            store.save_configuration(stale, 'admin')
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(store.effective_settings().LDAP_PORT, 389)

    def test_invalid_enable_does_not_write_or_change_active_values(self):
        for change in ({'LDAP_ENABLED': True, 'LDAP_HOST': ''}, {'ENTRA_ENABLED': True},
                       {'WINDOWS_SSO_ENABLED': True}, {'LDAP_HOST': 'https://wrong.example'}):
            with self.subTest(change=change), self.assertRaises(HTTPException) as error:
                store.save_configuration(self.update(**change), 'admin')
            self.assertEqual(error.exception.status_code, 422)
            self.assertEqual(store.configuration_view()['revision'], 'deployment')

    def test_malformed_credentials_cannot_be_saved(self):
        for name, value in [('keytab_base64', 'not-base64'), ('keytab_base64', 'cGxhaW4gdGV4dA=='),
                            ('ldap_ca_pem', 'not a certificate'), ('client_secret', '   ')]:
            update = self.update(); setattr(update, name, value)
            with self.subTest(name=name), self.assertRaises(HTTPException):
                store.save_configuration(update, 'admin')

    def test_persisted_values_are_used_by_existing_provider_status(self):
        from app.routers.sso_router import settings
        store.save_configuration(self.update(LDAP_HOST='dc.example.test', LDAP_ENABLED=True), 'admin')
        self.assertTrue(settings.LDAP_ENABLED)
        self.assertEqual(settings.LDAP_HOST, 'dc.example.test')


class ConfigurationApiTests(unittest.TestCase):
    update = ConfigurationStorageTests.update

    def setUp(self):
        ConfigurationStorageTests.setUp(self)
        app = FastAPI()
        app.include_router(routes.router)
        app.dependency_overrides[get_current_user_claims] = lambda: {'role': 'ADMIN', 'sub': 'test-admin'}
        app.dependency_overrides[routes.get_db] = lambda: None
        self.app = app
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_operator_cannot_read_or_write_configuration(self):
        self.app.dependency_overrides[get_current_user_claims] = lambda: {'role': 'OPERATOR', 'sub': 'operator'}
        self.assertEqual(self.client.get('/users/sign-in-configuration').status_code, 403)
        self.assertEqual(self.client.put('/users/sign-in-configuration', json=self.update().model_dump()).status_code, 403)

    def test_validation_never_echoes_secret_values(self):
        payload = self.update().model_dump()
        payload['client_secret'] = 'sensitive-value' * 1000
        response = self.client.put('/users/sign-in-configuration', json=payload)
        self.assertEqual(response.status_code, 422)
        self.assertNotIn('sensitive-value', response.text)

    def test_admin_save_and_read_are_not_cached_and_hide_credentials(self):
        payload = self.update().model_dump(); payload['client_secret'] = 'private-test-secret'
        response = self.client.put('/users/sign-in-configuration', json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        response = self.client.get('/users/sign-in-configuration')
        self.assertTrue(response.json()['credentials']['client_secret'])
        self.assertNotIn('private-test-secret', response.text)

    def test_anonymous_requests_are_rejected_by_access_gate(self):
        self.app.add_middleware(AccessGate, owner=self.app)
        self.assertEqual(self.client.get('/users/sign-in-configuration').status_code, 401)


if __name__ == '__main__':
    unittest.main()
