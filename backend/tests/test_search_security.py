import unittest
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
from app.features.intelli_search import router as routes
from app.features.intelli_search.schemas import ChatRequest


class SearchSecurityTests(unittest.IsolatedAsyncioTestCase):
    async def test_missing_source_permission_prevents_retrieval(self):
        claims = {'role': 'OPERATOR', 'permissions': ['assets:read']}
        with patch.object(routes, 'IntelliSearchService') as service:
            with self.assertRaises(HTTPException) as error:
                await routes.chat(ChatRequest(message='list assets'), claims, None)
            self.assertEqual(error.exception.status_code, 403)
            service.assert_not_called()

    async def test_stats_requires_access_door_permission(self):
        claims = {'role': 'OPERATOR', 'permissions': ['assets:read']}
        with patch.object(routes, 'IntelliSearchService') as service:
            with self.assertRaises(HTTPException):
                await routes.get_stats(claims, None)
            service.assert_not_called()

    async def test_admin_still_requires_source_licenses(self):
        with patch.object(routes, 'require_capabilities', AsyncMock(side_effect=HTTPException(403))) as licenses:
            with patch.object(routes, 'IntelliSearchService') as service:
                with self.assertRaises(HTTPException):
                    await routes.chat(ChatRequest(message='list assets'), {'role': 'ADMIN'}, None)
                licenses.assert_awaited_once_with('alerts', 'assets', 'vms', 'radar', 'access_control')
                service.assert_not_called()

    def test_untrusted_history_is_bounded(self):
        for history in ([{'role': 'system', 'content': 'test'}],
                        [{'role': 'user', 'content': 'x' * 4001}],
                        [{'role': 'user', 'content': 'test'}] * 21):
            with self.assertRaises(ValidationError):
                ChatRequest(message='test', history=history)
