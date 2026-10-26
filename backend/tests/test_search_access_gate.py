import unittest
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from app.core.access_gate import AccessGate


class SearchAccessTests(unittest.IsolatedAsyncioTestCase):
    async def check(self, path, method='POST', permissions=None, feature='intelli_search'):
        claims = {'sub': 'test', 'role': 'OPERATOR', 'permissions': permissions or []}
        scope = {'type': 'http', 'path': path, 'method': method,
                 'headers': [(b'authorization', b'Bearer test')]}
        with patch('app.core.access_gate.live_claims', AsyncMock(return_value=claims)), \
             patch('app.core.software_agreement.require_acceptance', AsyncMock()), \
             patch('app.licensing.enforcement.LicenseMiddleware.route_feature', return_value=feature):
            await AccessGate(None, None).check(scope)

    async def test_read_only_operator_can_query(self):
        await self.check('/api/intelli-search/chat', permissions=['intelli_search:read'])

    async def test_camera_viewing_is_read_only_but_control_is_not(self):
        await self.check('/api/vms/cameras/test-camera/stream/webrtc', permissions=['vms:read'], feature='vms')
        with self.assertRaises(HTTPException):
            await self.check('/api/vms/cameras/test-camera/ptz', permissions=['vms:read'], feature='vms')

    async def test_search_still_requires_read_permission(self):
        with self.assertRaises(HTTPException) as error:
            await self.check('/api/intelli-search/chat', permissions=['assets:read'])
        self.assertEqual(error.exception.status_code, 403)

    async def test_other_writes_are_not_exempt(self):
        for path, method in [('/api/intelli-search/chat', 'DELETE'), ('/api/intelli-search/settings', 'POST')]:
            with self.assertRaises(HTTPException) as error:
                await self.check(path, method, ['intelli_search:read'])
            self.assertEqual(error.exception.status_code, 403)

    async def test_source_permissions_still_checked(self):
        from app.features.intelli_search.router import require_search_sources
        with self.assertRaises(HTTPException):
            await require_search_sources({'role': 'OPERATOR', 'permissions': ['intelli_search:read']}, 'assets')
