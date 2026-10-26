import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from app.schemas import UserCreate, UserUpdate
from app.services import user_directory_service as service
from app.core.directory_auth import directory_dn, directory_session_key


class UserDirectoryManagementTests(unittest.TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4(), auth_provider='local', directory_dn=None, hashed_password='old-hash')
        self.cfg = SimpleNamespace(LDAP_USER_DNS={}, LDAP_ENABLED=False, LDAP_HOST='', LDAP_PORT=636, LDAP_USE_STARTTLS=False,
                                   ENTRA_USER_OBJECT_IDS={}, WINDOWS_USER_PRINCIPALS={})
        self.patches = [patch.object(service, 'settings', self.cfg),
                        patch.object(service, 'hash_password', side_effect=lambda value: 'hashed:' + value)]
        for p in self.patches:
            p.start(); self.addCleanup(p.stop)

    def data(self, **kw):
        return UserUpdate(username='alice', email='alice@example.test', **kw)

    def test_link_is_saved_and_old_local_hash_retired(self):
        service.apply_authentication(self.user, self.data(auth_provider='ldap', directory_dn='uid=alice,dc=example,dc=test'))
        self.assertEqual(self.user.auth_provider, 'ldap')
        self.assertNotEqual(self.user.hashed_password, 'old-hash')
        self.assertEqual(directory_dn(self.user, self.cfg), self.user.directory_dn)

    def test_directory_account_can_be_prepared_while_directory_disabled(self):
        service.apply_authentication(self.user, UserCreate(username='alice', email='alice@example.test',
            auth_provider='ldap', directory_dn='uid=alice,dc=example,dc=test'), creating=True)
        self.assertEqual(self.user.auth_provider, 'ldap')

    def test_directory_password_must_not_be_submitted(self):
        with self.assertRaises(HTTPException):
            service.apply_authentication(self.user, UserCreate(username='alice', email='alice@example.test',
                password='do-not-store-me', auth_provider='ldap', directory_dn='uid=alice,dc=example,dc=test'), creating=True)

    def test_invalid_dn_rejected(self):
        for dn in ('', 'alice@example.test', 'a\x00b'):
            with self.subTest(dn=dn), self.assertRaises(HTTPException):
                service.apply_authentication(self.user, self.data(auth_provider='ldap', directory_dn=dn))

    def test_self_authentication_change_rejected(self):
        with self.assertRaises(HTTPException):
            service.apply_authentication(self.user, self.data(auth_provider='ldap', directory_dn='uid=alice,dc=test'), actor_id=self.user.id)

    def test_switch_back_requires_new_local_password(self):
        self.user.auth_provider='ldap'; self.user.directory_dn='uid=alice,dc=test'
        with self.assertRaises(HTTPException):
            service.apply_authentication(self.user, self.data(auth_provider='local'))
        service.apply_authentication(self.user, self.data(auth_provider='local', new_local_password='New-local-password-2026'))
        self.assertIsNone(self.user.directory_dn)
        self.assertIsNone(directory_dn(self.user, self.cfg))
        self.assertEqual(self.user.hashed_password, 'hashed:New-local-password-2026')

    def test_missing_fields_preserve_existing_link(self):
        self.user.auth_provider='ldap'; self.user.directory_dn='uid=alice,dc=test'
        service.apply_authentication(self.user, self.data())
        self.assertEqual(self.user.directory_dn, 'uid=alice,dc=test')

    def test_broken_persisted_link_never_falls_back(self):
        self.user.auth_provider='ldap'
        self.assertEqual(directory_dn(self.user, self.cfg), '')
        self.assertIsNotNone(directory_session_key(self.user, self.cfg))

    def test_deployment_mapping_cannot_be_overridden(self):
        self.cfg.LDAP_USER_DNS[str(self.user.id)]='uid=alice,dc=test'
        with self.assertRaises(HTTPException):
            service.apply_authentication(self.user, self.data(auth_provider='local'))

    def test_relinking_changes_session_identity(self):
        self.user.auth_provider='ldap'; self.user.directory_dn='uid=alice,dc=test'
        old = directory_session_key(self.user, self.cfg)
        service.apply_authentication(self.user, self.data(auth_provider='ldap', directory_dn='uid=alice2,dc=test'))
        self.assertNotEqual(old, directory_session_key(self.user, self.cfg))

    def test_local_password_bcrypt_limit_and_minimum(self):
        for password in ('short', 'a'*73, 'é'*40):
            with self.subTest(length=len(password)), self.assertRaises(HTTPException):
                service.local_password_hash(password)

    def test_unknown_auth_provider_rejected(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):
            self.data(auth_provider='invalid')


if __name__ == '__main__':
    unittest.main()
