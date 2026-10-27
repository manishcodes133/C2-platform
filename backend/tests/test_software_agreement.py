import unittest
from datetime import datetime, timezone, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError
from starlette.websockets import WebSocketDisconnect
from app.config import settings

from app.core import software_agreement as agreement
from app.core.access_gate import AccessGate
from app.database import get_db
from app.routers.software_agreement_router import router


class ReceiptTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.user = str(uuid4())
        self.stamp = datetime(2026, 10, 14, tzinfo=timezone.utc)
        self.db = AsyncMock()

    def row(self, signature):
        result = MagicMock()
        result.mappings.return_value.first.return_value = {
            'accepted_at': self.stamp, 'receipt_hmac': signature}
        self.db.execute.return_value = result

    async def test_valid_receipt_and_tamper_detection(self):
        signature = agreement.receipt_signature(self.user, agreement.AGREEMENT_VERSION,
                                                agreement.document_hash(), self.stamp)
        self.row(signature)
        self.assertEqual(await agreement.acceptance(self.db, self.user), self.stamp)
        with patch.object(agreement, 'AGREEMENT_VERSION', 'next-version'):
            self.assertIsNone(await agreement.acceptance(self.db, self.user))
        self.assertIsNone(await agreement.acceptance(self.db, str(uuid4())))
        self.row('0' * 64)
        self.assertIsNone(await agreement.acceptance(self.db, self.user))

    async def test_stale_document_cannot_be_accepted(self):
        for version, digest in [('old', agreement.document_hash()), (agreement.AGREEMENT_VERSION, '0' * 64)]:
            with self.assertRaises(HTTPException) as raised:
                await agreement.accept(self.db, self.user, version, digest)
            self.assertEqual(raised.exception.status_code, 409)
        self.db.execute.assert_not_called()

    async def test_insert_uses_server_time_identity_and_archived_document(self):
        clock = MagicMock()
        clock.scalar_one.return_value = self.stamp
        self.db.execute.return_value = clock
        with patch.object(agreement, 'acceptance', AsyncMock(return_value=self.stamp)):
            recorded = await agreement.accept(self.db, self.user, agreement.AGREEMENT_VERSION, agreement.document_hash())
        self.assertEqual(recorded, self.stamp)
        statement, values = self.db.execute.call_args.args
        self.assertIn('ON CONFLICT', str(statement))
        self.assertEqual(str(values['user_id']), self.user)
        self.assertEqual(values['document'], agreement.document_text())
        self.assertEqual(values['stamp'], self.stamp)
        self.db.commit.assert_awaited_once()

    def test_signature_binds_version_content_and_time(self):
        sign = lambda v, d, t: agreement.receipt_signature(self.user, v, d, t)
        original = sign('1', 'a', self.stamp)
        self.assertNotEqual(original, sign('2', 'a', self.stamp))
        self.assertNotEqual(original, sign('1', 'b', self.stamp))
        self.assertNotEqual(original, sign('1', 'a', self.stamp + timedelta(seconds=1)))
        self.assertEqual(original, sign('1', 'a', self.stamp.astimezone(timezone(timedelta(hours=5)))))


class AgreementBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(router)
        self.app.add_api_route('/licensing/test-operation', lambda: {'ok': True})
        self.app.add_api_route('/auth/logout', lambda: {'ok': True}, methods=['POST'])
        self.app.add_middleware(AccessGate, owner=self.app)
        self.db = AsyncMock()
        self.app.dependency_overrides[get_db] = lambda: self.db
        self.user = str(uuid4())
        self.claims = patch('app.core.access_gate.live_claims', AsyncMock(return_value={'sub': self.user, 'role': 'ADMIN'}))
        self.claims.start(); self.addCleanup(self.claims.stop)
        self.guard = patch.object(agreement, 'require_acceptance', AsyncMock(side_effect=HTTPException(403, {'code': 'AGREEMENT_REQUIRED'})))
        self.check = self.guard.start(); self.addCleanup(self.guard.stop)
        self.client = TestClient(self.app)
        self.headers = {'Authorization': 'Bearer test-token'}

    def test_document_public_and_uncached(self):
        response = self.client.get('/legal/agreement')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(len(response.json()['sections']), 13)
        self.assertEqual(response.json()['content_sha256'], agreement.document_hash())

    def test_anonymous_cannot_accept(self):
        self.assertEqual(self.client.post('/legal/acceptance', json={}).status_code, 401)

    def test_operational_api_blocked_until_acceptance(self):
        response = self.client.get('/licensing/test-operation', headers=self.headers)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()['detail']['code'], 'AGREEMENT_REQUIRED')
        self.check.side_effect = None
        self.assertEqual(self.client.get('/licensing/test-operation', headers=self.headers).status_code, 200)

    def test_storage_failure_is_closed(self):
        self.check.side_effect = SQLAlchemyError('unavailable')
        self.assertEqual(self.client.get('/licensing/test-operation', headers=self.headers).status_code, 503)

    def test_decline_can_logout_without_acceptance(self):
        self.assertEqual(self.client.post('/auth/logout', headers=self.headers).status_code, 200)
        self.check.assert_not_awaited()

    def test_acceptance_uses_authenticated_account(self):
        payload = {'agreed': True, 'version': agreement.AGREEMENT_VERSION, 'content_sha256': agreement.document_hash()}
        with patch.object(agreement, 'accept', AsyncMock(return_value=datetime.now(timezone.utc))) as save:
            response = self.client.post('/legal/acceptance', json=payload, headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(save.call_args.args[1], self.user)
        self.check.assert_not_awaited()
        for change in [{'agreed': False}, {'user_id': str(uuid4())}, {'accepted_at': '2020-01-01'}]:
            self.assertEqual(self.client.post('/legal/acceptance', json={**payload, **change}, headers=self.headers).status_code, 422)

    def test_untrusted_origin_cannot_accept(self):
        response = self.client.post('/legal/acceptance', json={}, headers={**self.headers, 'Origin': 'https://untrusted.invalid'})
        self.assertEqual(response.status_code, 403)

    def test_cookie_acceptance_requires_csrf(self):
        with patch.object(settings, 'BACKEND_CORS_ORIGINS', ['https://c2.example.test']):
            self.client.cookies.set(settings.ACCESS_TOKEN_COOKIE_NAME, 'test-token')
            response = self.client.post('/legal/acceptance', json={}, headers={'Origin': 'https://c2.example.test'})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()['detail'], 'Invalid CSRF token')

    def test_websocket_cannot_bypass_agreement(self):
        with self.assertRaises(WebSocketDisconnect) as raised:
            with self.client.websocket_connect('/ws/events', headers=self.headers):
                pass
        self.assertEqual(raised.exception.code, 4403)


if __name__ == '__main__':
    unittest.main()
