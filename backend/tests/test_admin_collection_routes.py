"""Collection requests must not redirect across a TLS proxy boundary."""
import unittest
from unittest.mock import AsyncMock, Mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.database import get_db
from app.deps import get_current_user_claims
from app.routers import users_router, roles_router, permissions_router


class AdminCollectionRoutesTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        for module in (users_router, roles_router, permissions_router):
            self.app.include_router(module.router)
        result = Mock()
        result.scalars.return_value.all.return_value = []
        self.db = Mock(execute=AsyncMock(return_value=result))
        self.app.dependency_overrides[get_db] = lambda: self.db
        self.app.dependency_overrides[get_current_user_claims] = lambda: {'role': 'ADMIN'}
        self.client = TestClient(self.app, follow_redirects=False)
        self.addCleanup(self.client.close)

    def test_lists_respond_directly_with_either_slash_style(self):
        for resource in ('users', 'roles', 'permissions'):
            for suffix in ('', '/'):
                with self.subTest(resource=resource, suffix=suffix):
                    response = self.client.get('/' + resource + suffix)
                    self.assertEqual(response.status_code, 200, response.text)
                    self.assertEqual(response.json(), [])
                    self.assertNotIn('location', response.headers)

    def test_create_requests_reach_validation_without_redirecting(self):
        for resource in ('users', 'roles', 'permissions'):
            for suffix in ('', '/'):
                response = self.client.post('/' + resource + suffix, json={})
                self.assertEqual(response.status_code, 422, response.text)
                self.assertNotIn('location', response.headers)

    def test_both_styles_still_require_admin(self):
        self.app.dependency_overrides[get_current_user_claims] = lambda: {'role': 'OPERATOR'}
        for resource in ('users', 'roles', 'permissions'):
            for suffix in ('', '/'):
                for method in ('GET', 'POST'):
                    response = self.client.request(method, '/' + resource + suffix, json={})
                    self.assertEqual(response.status_code, 403, response.text)
        self.db.execute.assert_not_awaited()


if __name__ == '__main__':
    unittest.main()
