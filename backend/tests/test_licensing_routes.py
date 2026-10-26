"""HTTP regression tests for licensing before FastAPI slash redirects.

Only license storage is replaced: real routing, middleware, entitlement checks,
redirects and authentication dependencies run without the application database.
"""
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.licensing.codec import LicenseError

# Load under a separate name so this test cannot replace production service
# settings or interfere with the PostgreSQL suite in the same test process.
service = types.ModuleType('app.licensing.service')
service.load_license = AsyncMock()
service.verify_token = None
service.LOCK_ID = 724219031
spec = importlib.util.spec_from_file_location(
    'app.licensing._route_test',
    Path(__file__).resolve().parents[1] / 'app/licensing/enforcement.py')
enforcement = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {'app.licensing.service': service}):
    spec.loader.exec_module(enforcement)


class LicenseRouteTests(unittest.TestCase):
    def setUp(self):
        self.payload = {'features': ['users', 'roles', 'permissions'], 'pages': ['/admin/users']}
        self.database = types.ModuleType('app.database')
        self.database.AsyncSessionLocal = lambda: AsyncMock()
        self.db_patch = patch.dict(sys.modules, {'app.database': self.database})
        self.db_patch.start()
        self.addCleanup(self.db_patch.stop)
        self.load_patch = patch.object(enforcement, 'load_license', AsyncMock(return_value=self.payload))
        self.load = self.load_patch.start()
        self.addCleanup(self.load_patch.stop)
        self.app = FastAPI()
        for feature in ('users', 'roles', 'permissions'):
            async def endpoint():
                return {'ok': True}
            endpoint.__module__ = 'app.routers.' + feature + '_router'
            self.app.add_api_route('/' + feature + '/', endpoint, methods=['POST'])
            self.app.add_api_route('/' + feature + '/', endpoint, methods=['GET'])
        async def unknown():
            return {'should_not_run': True}
        self.app.add_api_route('/unknown/', unknown)
        self.app.add_middleware(enforcement.LicenseMiddleware, owner=self.app)
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)

    def test_valid_user_management_apis_redirect_and_succeed(self):
        for feature in ('users', 'roles', 'permissions'):
            for method in ('GET', 'POST'):
                with self.subTest(feature=feature, method=method):
                    response = self.client.request(method, '/' + feature, follow_redirects=False)
                    self.assertEqual(response.status_code, 307)
                    self.assertEqual(response.headers['location'], 'http://testserver/' + feature + '/')
                    response = self.client.request(method, '/' + feature)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json(), {'ok': True})
                    self.assertEqual(self.client.request(method, '/' + feature + '/').status_code, 200)

    def test_missing_feature_or_page_blocks_both_spellings(self):
        for payload in ({'features': [], 'pages': ['/admin/users']},
                        {'features': ['users', 'roles', 'permissions'], 'pages': []},
                        {'features': ['users'], 'pages': ['/admin/assets']}):
            self.load.return_value = payload
            for feature in ('users', 'roles', 'permissions'):
                for suffix in ('', '/'):
                    with self.subTest(payload=payload, feature=feature, suffix=suffix):
                        response = self.client.get('/' + feature + suffix, follow_redirects=False)
                        self.assertEqual(response.status_code, 403)
                        self.assertEqual(response.json()['code'], 'LICENSE_FEATURE_DENIED')

    def test_unknown_endpoints_and_prefix_lookalikes_remain_blocked(self):
        for path in ('/unknown', '/unknown/', '/users-extra', '/users/missing', '/missing'):
            response = self.client.get(path, follow_redirects=False)
            self.assertEqual(response.status_code, 403, path)

    def test_disabled_slash_redirect_does_not_grant_alias(self):
        self.app.router.redirect_slashes = False
        self.assertEqual(self.client.get('/users').status_code, 403)
        self.assertEqual(self.client.get('/users/').status_code, 200)

    def test_method_mismatch_does_not_grant_access(self):
        for path in ('/users', '/users/'):
            self.assertEqual(self.client.delete(path).status_code, 403)

    def test_exact_unknown_route_wins_over_licensed_slash_route(self):
        async def unknown():
            return {'should_not_run': True}
        self.app.add_api_route('/users', unknown)
        self.assertEqual(self.client.get('/users').status_code, 403)

    def test_partial_match_prevents_slash_fallback(self):
        async def unknown():
            return {'should_not_run': True}
        self.app.add_api_route('/users', unknown, methods=['DELETE'])
        self.assertEqual(self.client.get('/users').status_code, 403)

    def test_reverse_slash_redirect(self):
        async def endpoint():
            return {'ok': True}
        endpoint.__module__ = 'app.routers.users_router'
        self.app.add_api_route('/user-list', endpoint)
        response = self.client.get('/user-list/', follow_redirects=False)
        self.assertEqual(response.status_code, 307)
        self.assertEqual(self.client.get('/user-list/').status_code, 200)

    def test_license_failure_still_blocks_before_redirect(self):
        for code in ('LICENSE_EXPIRED', 'LICENSE_MISSING', 'LICENSE_SIGNATURE_INVALID'):
            self.load.side_effect = LicenseError(code, 'Invalid license')
            response = self.client.get('/users', follow_redirects=False)
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.json()['code'], code)

    def test_authentication_and_generic_forbidden_remain_separate(self):
        for status in (401, 403):
            async def protected():
                raise HTTPException(status, 'Authentication or role required')
            protected.__module__ = 'app.routers.users_router'
            self.app.add_api_route('/protected-' + str(status) + '/', protected)
            response = self.client.get('/protected-' + str(status))
            self.assertEqual(response.status_code, status)
            self.assertNotIn('code', response.json())

    def test_websocket_paths_are_not_slash_normalized(self):
        middleware = enforcement.LicenseMiddleware(self.app, self.app)
        scope = {'type': 'websocket', 'path': '/users', 'root_path': '', 'headers': []}
        self.assertIsNone(middleware.route_feature(scope))




class VmsPageRouteTests(LicenseRouteTests):
    def test_dedicated_vms_apis_require_page_grants(self):
        async def vms_endpoint():
            return {'ok': True}
        vms_endpoint.__module__ = 'app.modules.vms.api.router'
        for path in ('/api/vms/bookmarks', '/api/vms/cameras/camera1/playback', '/api/vms/cameras/camera1/recordings', '/api/vms/exports', '/api/vms/download', '/api/vms/playback-stream'):
            self.app.add_api_route(path, vms_endpoint)
            for suffix in ('', '/'):
                self.load.return_value = {'features': ['vms'], 'pages': ['/vms']}
                response = self.client.get(path + suffix)
                self.assertEqual(response.status_code, 403, path)
                self.assertEqual(response.json()['code'], 'LICENSE_PAGE_DENIED')
                required = '/vms/bookmarks' if 'bookmarks' in path else '/vms/playback'
                self.load.return_value = {'features': ['vms'], 'pages': [required]}
                self.assertEqual(self.client.get(path + suffix).status_code, 200, path)


if __name__ == '__main__':
    unittest.main()
