import unittest
from unittest.mock import AsyncMock, MagicMock
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.core.permission_catalog import permission_catalog
from app.core.route_features import FEATURES
from app.database import get_db
from app.deps import get_current_user_claims
from app.routers.permissions_router import router as permissions
from app.routers.roles_router import router as roles


class PermissionMatrixTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(permissions)
        self.app.include_router(roles)
        self.db = AsyncMock()
        self.app.dependency_overrides[get_db] = lambda: self.db
        self.app.dependency_overrides[get_current_user_claims] = lambda: {'sub': 'test', 'role': 'ADMIN'}
        self.client = TestClient(self.app)

    def test_catalog_covers_current_features_without_wildcards(self):
        catalog = self.client.get('/permissions/catalog').json()
        self.assertEqual({p['resource'] for p in catalog}, set(FEATURES))
        self.assertEqual(len(catalog), len(FEATURES) * 2)
        self.assertEqual({p['action'] for p in catalog}, {'read', 'write'})
        self.db.execute.assert_not_called()

    def test_sync_inserts_permissions_only_and_is_conflict_safe(self):
        result = MagicMock()
        result.scalars.return_value.all.return_value = [101, 102]
        self.db.execute.return_value = result
        response = self.client.post('/permissions/sync-catalog')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'added': 2})
        sql = str(self.db.execute.call_args.args[0])
        self.assertIn('ON CONFLICT', sql)
        self.assertNotIn('role_permissions', sql)
        self.db.commit.assert_awaited_once()

    def test_direct_grants_are_separate_from_inheritance(self):
        result = MagicMock()
        result.scalars.return_value.all.return_value = [5]
        self.db.execute.return_value = result
        self.assertEqual(self.client.get('/roles/2/direct-permissions').json(), [5])
        self.assertNotIn('role_inheritance', str(self.db.execute.call_args.args[0]))

    def test_non_admin_cannot_sync_inspect_or_remove_grants(self):
        self.app.dependency_overrides[get_current_user_claims] = lambda: {'sub': 'test', 'role': 'OPERATOR'}
        for method, path in [('get', '/permissions/catalog'), ('post', '/permissions/sync-catalog'),
                             ('get', '/roles/2/direct-permissions'), ('delete', '/roles/2/permissions/5')]:
            self.assertEqual(getattr(self.client, method)(path).status_code, 403)
        self.db.execute.assert_not_called()
