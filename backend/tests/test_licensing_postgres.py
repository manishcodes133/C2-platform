"""Isolated integration tests. LICENSE_TEST_DATABASE_URL must name license_test.

Never point these tests at an application database; they recreate test tables.
Run in a separate process from the application's other tests (no hardware imports).
"""
import asyncio
from concurrent.futures import ThreadPoolExecutor
import importlib
import json
import os
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import test_licensing_codec as codec_tests

DATABASE_URL = os.environ.get('LICENSE_TEST_DATABASE_URL', '')


@unittest.skipUnless(DATABASE_URL, 'Set LICENSE_TEST_DATABASE_URL for a disposable license_test database')
class PostgresLicenseTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from sqlalchemy import create_engine, text
        from sqlalchemy.engine import make_url
        from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
        url = make_url(DATABASE_URL)
        if url.database != 'license_test' or url.host not in ('127.0.0.1', 'localhost'):
            raise RuntimeError('Tests require a loopback database named license_test')
        self.text = text
        self.sync = create_engine(url.set(drivername='postgresql+psycopg2'))
        self.engine = create_async_engine(url.set(drivername='postgresql+asyncpg'))
        self.sessions = async_sessionmaker(self.engine)
        with self.sync.begin() as conn:
            conn.exec_driver_sql('DROP TABLE IF EXISTS assets, users, installation_license, installation_license_history, installation_license_usage, installation_license_pending, installation_license_state, installation_license_revocations CASCADE')
            conn.exec_driver_sql('CREATE TABLE assets (id integer PRIMARY KEY); CREATE TABLE users (id integer PRIMARY KEY)')
            conn.execute(text((Path(__file__).resolve().parents[1] / 'app/licensing/schema.sql').read_text()))
        self.codec = codec_tests.LicenseCodecTests(); self.codec.setUp()
        self.codec.payload['starts_at'] = '2020-01-01T00:00:00Z'
        self.codec.payload['expires_at'] = '2099-01-01T00:00:00Z'
        config = types.ModuleType('app.config')
        config.settings = types.SimpleNamespace(LICENSE_PUBLIC_KEYS=self.codec.keys, LICENSE_ORGANIZATION_ID='test-org')
        database = types.ModuleType('app.database'); database.AsyncSessionLocal = self.sessions
        self.patcher = patch.dict(sys.modules, {'app.config': config, 'app.database': database})
        self.patcher.start()
        self.service = importlib.import_module('app.licensing.service')
        self.service.settings = config.settings
        self.lifecycle = importlib.import_module("app.licensing.lifecycle")
        self.lifecycle.settings = config.settings
        self.machine_patch = patch.object(self.service, 'current_machine_id', return_value=self.codec.payload['machine_id'])
        self.machine_mock = self.machine_patch.start()
        self.addCleanup(self.machine_patch.stop)
        self.enforcement = importlib.import_module('app.licensing.enforcement')
        self.config = config.settings
        async with self.sessions() as db:
            await self.service.import_license(db, self.codec.token(), str(uuid4()))

    async def asyncTearDown(self):
        self.patcher.stop()
        await self.engine.dispose()
        self.sync.dispose()

    def insert(self, value):
        from sqlalchemy.exc import DBAPIError
        try:
            with self.sync.begin() as conn:
                conn.execute(self.text('INSERT INTO assets VALUES (:id)'), {'id': value})
            return True
        except DBAPIError as exc:
            if 'LICENSE_LIMIT_REACHED' not in str(exc.orig): raise
            return False

    async def test_concurrent_quota(self):
        def run():
            with ThreadPoolExecutor(max_workers=12) as pool:
                return list(pool.map(self.insert, range(40)))
        results = await asyncio.to_thread(run)
        self.assertEqual(sum(results), 10)
        with self.sync.connect() as conn:
            self.assertEqual(conn.execute(self.text('SELECT count(*) FROM assets')).scalar_one(), 10)
            self.assertEqual(conn.execute(self.text("SELECT used FROM installation_license_usage WHERE resource='assets'")).scalar_one(), 10)

    async def test_metadata_matches_sql_migration(self):
        from sqlalchemy import MetaData, inspect
        from app.licensing.storage import register_tables
        metadata = MetaData(); register_tables(metadata)
        inspector = inspect(self.sync)
        for table in metadata.tables.values():
            actual = {column['name']: column['nullable'] for column in inspector.get_columns(table.name)}
            self.assertEqual(actual, {column.name: column.nullable for column in table.columns})

    async def test_bulk_rollback_and_conflict(self):
        from sqlalchemy.exc import DBAPIError
        with self.assertRaises(DBAPIError), self.sync.begin() as conn:
            conn.exec_driver_sql('INSERT INTO assets SELECT generate_series(1,11)')
        with self.sync.begin() as conn:
            self.assertEqual(conn.exec_driver_sql('SELECT count(*) FROM assets').scalar_one(), 0)
            conn.exec_driver_sql('INSERT INTO assets VALUES (1)')
            conn.exec_driver_sql('INSERT INTO assets VALUES (1) ON CONFLICT DO NOTHING')
            self.assertEqual(conn.exec_driver_sql("SELECT used FROM installation_license_usage WHERE resource='assets'").scalar_one(), 1)
            conn.exec_driver_sql('DELETE FROM assets WHERE id=1')
            self.assertEqual(conn.exec_driver_sql("SELECT used FROM installation_license_usage WHERE resource='assets'").scalar_one(), 0)

    async def test_users_and_missing_expired_license(self):
        from sqlalchemy.exc import DBAPIError
        with self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO users SELECT generate_series(1,4)')
        with self.assertRaises(DBAPIError), self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO users VALUES (5)')
        with self.sync.begin() as conn: conn.exec_driver_sql("UPDATE installation_license SET expires_at='2020-01-01'")
        with self.assertRaises(DBAPIError), self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO assets VALUES (1)')
        with self.sync.begin() as conn: conn.exec_driver_sql('DELETE FROM installation_license')
        with self.assertRaises(DBAPIError), self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO assets VALUES (1)')

    async def test_replay_and_downgrade(self):
        from app.licensing.codec import LicenseError
        async with self.sessions() as db:
            await self.service.import_license(db, self.codec.token(), str(uuid4()))
        with self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO assets VALUES (1), (2)')
        self.codec.payload.update(sequence=2, license_id=str(uuid4()), max_assets=1)
        with self.assertRaises(LicenseError):
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))
        self.codec.payload['max_assets'] = 3
        async with self.sessions() as db: await self.service.import_license(db, self.codec.token(), str(uuid4()))
        self.codec.payload.update(sequence=1, license_id=str(uuid4()))
        with self.assertRaises(LicenseError):
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))

    async def test_signed_projection_and_worker_verification(self):
        from app.licensing.codec import LicenseError
        self.enforcement.register_insert_verification(self.sync)
        with self.sync.begin() as conn:
            conn.exec_driver_sql('INSERT INTO assets VALUES (1)')
            conn.exec_driver_sql('UPDATE installation_license SET max_assets=999')
        with self.assertRaises(LicenseError), self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO assets VALUES (2)')
        with self.assertRaises(LicenseError):
            async with self.sessions() as db: await self.service.load_license(db)

    async def test_http_and_websocket_gates(self):
        from fastapi import FastAPI, APIRouter, WebSocket
        from httpx import AsyncClient, ASGITransport
        app = FastAPI()
        router = APIRouter()
        async def assets(): return {'ok': True}
        assets.__module__ = 'app.routers.assets_router'
        router.add_api_route('/assets', assets)
        app.include_router(router)
        app.add_middleware(self.enforcement.LicenseMiddleware, owner=app)
        async with AsyncClient(transport=ASGITransport(app), base_url='http://test') as client:
            response = await client.get('/assets')
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual((await client.get('/unmapped')).status_code, 403)
            with self.sync.begin() as conn: conn.exec_driver_sql("UPDATE installation_license SET token='{}'")
            response = await client.get('/assets')
            self.assertEqual(response.status_code, 403)
            self.assertTrue(response.json()['code'].startswith('LICENSE_'))
        messages = []
        async def send(message): messages.append(message)
        async def receive(): return {'type': 'websocket.connect'}
        middleware = self.enforcement.LicenseMiddleware(app, app)
        await middleware({'type': 'websocket', 'path': '/assets', 'headers': [], 'query_string': b''}, receive, send)
        self.assertEqual(messages[0]['code'], 4403)

    async def test_idle_socket_and_http_stream_revalidation(self):
        from unittest.mock import AsyncMock
        from app.licensing.codec import LicenseError
        messages = []
        async def send(message): messages.append(message)
        async def receive(): return {'type': 'websocket.connect'}
        async def socket_app(scope, receive, send):
            await send({'type': 'websocket.accept'})
            await asyncio.Event().wait()
        middleware = self.enforcement.LicenseMiddleware(socket_app, None)
        middleware.recheck_seconds = 0.01
        middleware.check = AsyncMock(side_effect=[self.codec.payload, LicenseError('LICENSE_EXPIRED', 'expired')])
        await asyncio.wait_for(middleware({'type': 'websocket', 'path': '/test'}, receive, send), timeout=2)
        self.assertEqual(messages[-1]['code'], 4403)
        messages.clear()
        async def streaming_app(scope, receive, send):
            await send({'type': 'http.response.start', 'status': 200, 'headers': []})
            await asyncio.sleep(0.02)
            await send({'type': 'http.response.body', 'body': b'private content', 'more_body': True})
        middleware = self.enforcement.LicenseMiddleware(streaming_app, None)
        middleware.recheck_seconds = 0.01
        middleware.check = AsyncMock(side_effect=[self.codec.payload, LicenseError('LICENSE_EXPIRED', 'expired')])
        await middleware({'type': 'http', 'path': '/test', 'method': 'GET'}, receive, send)
        self.assertEqual(messages[-1]['body'], b'')
        self.assertFalse(messages[-1]['more_body'])

    async def test_api_admin_status_validation_and_import(self):
        from fastapi import FastAPI, Request, HTTPException
        from httpx import AsyncClient, ASGITransport
        from sqlalchemy.orm import declarative_base
        from sqlalchemy import Column, Integer, String, Boolean, ForeignKey
        from sqlalchemy.dialects.postgresql import UUID
        Base = declarative_base()
        class Role(Base):
            __tablename__ = 'license_api_roles'
            id = Column(Integer, primary_key=True)
            name = Column(String)
        class User(Base):
            __tablename__ = 'license_api_users'
            id = Column(UUID(as_uuid=True), primary_key=True)
            role_id = Column(Integer, ForeignKey(Role.id))
            is_active = Column(Boolean)
        admin_id, operator_id = uuid4(), uuid4()
        with self.sync.begin() as conn:
            Base.metadata.drop_all(conn); Base.metadata.create_all(conn)
            conn.execute(Role.__table__.insert(), [{'id': 1, 'name': 'ADMIN'}, {'id': 2, 'name': 'OPERATOR'}])
            conn.execute(User.__table__.insert(), [{'id': admin_id, 'role_id': 1, 'is_active': True}, {'id': operator_id, 'role_id': 2, 'is_active': True}])
        async def claims(request: Request):
            subject = request.headers.get('authorization', '').removeprefix('Bearer ')
            if not subject: raise HTTPException(401, 'Authentication required')
            # Simulate a stale ADMIN token: API must consult current DB role.
            return {'sub': subject, 'role': 'ADMIN'}
        async def get_db():
            async with self.sessions() as db: yield db
        sys.modules['app.database'].get_db = get_db
        models = types.ModuleType('app.models'); models.User = User; models.Role = Role
        deps = types.ModuleType('app.deps'); deps.get_current_user_claims = claims
        self.config.BACKEND_CORS_ORIGINS = ['http://test']
        with patch.dict(sys.modules, {'app.models': models, 'app.deps': deps}):
            api = importlib.import_module('app.licensing.api')
            api_machine_patch = patch.object(api, 'current_machine_id', return_value=self.codec.payload['machine_id'])
            api_machine_patch.start()
            self.addCleanup(api_machine_patch.stop)
            app = FastAPI(); app.include_router(api.router)
            from app.licensing.codec import LicenseError
            app.add_exception_handler(LicenseError, self.enforcement.license_exception_handler)
            app.add_middleware(self.enforcement.LicenseMiddleware, owner=app)
            async with AsyncClient(transport=ASGITransport(app), base_url='http://test') as client:
                self.assertEqual((await client.get('/licensing/status')).status_code, 401)
                client.headers['Authorization'] = f'Bearer {operator_id}'
                self.assertEqual((await client.get('/licensing/catalog')).status_code, 403)
                self.assertEqual((await client.get('/licensing/status')).status_code, 200)
                client.headers['Authorization'] = f'Bearer {admin_id}'
                self.assertEqual((await client.post('/licensing/validate', json={'token': '{}'})).status_code, 403)
                self.codec.payload.update(sequence=2, license_id=str(uuid4()))
                token = self.codec.token()
                self.assertEqual((await client.post('/licensing/validate', json={'token': token})).status_code, 200)
                self.assertEqual((await client.post('/licensing/import', json={'token': token}, headers={'Origin': 'https://untrusted.example'})).status_code, 403)
                self.assertEqual((await client.post('/licensing/import', json={'token': token}, headers={'Origin': 'http://test'})).status_code, 200)
                with self.sync.begin() as conn: conn.exec_driver_sql("UPDATE installation_license SET token='{}'")
                response = await client.get('/licensing/status')
                self.assertEqual(response.status_code, 200)
                self.assertFalse(response.json()['valid'])
                identity = await client.get('/licensing/machine')
                self.assertEqual(identity.status_code, 200)
                self.assertEqual(identity.json()['machine_id'], self.codec.payload['machine_id'])
                with self.sync.begin() as conn: conn.execute(User.__table__.update().where(User.id == admin_id).values(is_active=False))
                self.assertEqual((await client.get('/licensing/status')).status_code, 401)


    async def test_signed_user_management_entitlements_and_slash_redirects(self):
        from fastapi import FastAPI
        from httpx import AsyncClient, ASGITransport
        app = FastAPI()
        for feature in ('users', 'roles', 'permissions'):
            async def endpoint():
                return {'ok': True}
            endpoint.__module__ = 'app.routers.' + feature + '_router'
            app.add_api_route('/' + feature + '/', endpoint, methods=['POST'])
            app.add_api_route('/' + feature + '/', endpoint, methods=['GET'])
        app.add_middleware(self.enforcement.LicenseMiddleware, owner=app)
        async with AsyncClient(transport=ASGITransport(app), base_url='http://test', follow_redirects=True) as client:
            # The initial authentic signed license grants only assets.
            for path in ('/users', '/users/', '/roles', '/permissions'):
                response = await client.get(path)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json()['code'], 'LICENSE_FEATURE_DENIED')
            self.codec.payload.update(sequence=2, license_id=str(uuid4()),
                                      features=['users', 'roles', 'permissions'], pages=['/admin/users'])
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))
            for feature in ('users', 'roles', 'permissions'):
                response = await client.get('/' + feature)
                self.assertEqual([r.status_code for r in response.history], [307])
                self.assertEqual(response.status_code, 200)
            # A later valid signature with the feature but no consuming page
            # must immediately revoke access; no state/cache may retain it.
            self.codec.payload.update(sequence=3, license_id=str(uuid4()), pages=[])
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))
            for path in ('/users', '/users/', '/roles', '/permissions'):
                self.assertEqual((await client.get(path)).status_code, 403)


    async def test_wrong_machine_and_helper_failure_do_not_change_installed_license(self):
        from app.licensing.codec import LicenseError
        original_id = self.codec.payload['machine_id']
        self.codec.payload.update(sequence=2, license_id=str(uuid4()), machine_id='sha256:'+'b'*64)
        with self.assertRaises(LicenseError) as error:
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_MISMATCH')
        async with self.sessions() as db:
            self.assertEqual((await self.service.load_license(db))['sequence'], 1)
        self.machine_mock.return_value = 'sha256:'+'c'*64
        with self.assertRaises(LicenseError) as error:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_MISMATCH')
        self.machine_mock.side_effect = LicenseError('LICENSE_MACHINE_UNAVAILABLE', 'offline')
        with self.assertRaises(LicenseError) as error:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_UNAVAILABLE')

    async def test_legacy_license_import_denied(self):
        from app.licensing.codec import LicenseError
        self.codec.payload.update(sequence=2, license_id=str(uuid4()), version=1)
        self.codec.payload.pop('machine_id')
        with self.assertRaises(LicenseError) as error:
            async with self.sessions() as db:
                await self.service.import_license(db, self.codec.token(), str(uuid4()))
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_REQUIRED')



    async def test_staging_expiration_and_automatic_renewal(self):
        from datetime import datetime, timezone, timedelta
        from app.licensing.codec import LicenseError
        # Actual DB/server time, with no system-clock or signed-payload manipulation.
        boundary = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(seconds=3)
        self.codec.payload.update(sequence=2, license_id=str(uuid4()), expires_at=boundary.strftime('%Y-%m-%dT%H:%M:%SZ'))
        async with self.sessions() as db:
            await self.service.import_license(db, self.codec.token(), str(uuid4()))
        self.codec.payload.update(sequence=3, license_id=str(uuid4()), starts_at=(boundary + timedelta(seconds=1)).strftime('%Y-%m-%dT%H:%M:%SZ'), expires_at='2099-01-01T00:00:00Z')
        token = self.codec.token()
        async with self.sessions() as db:
            await self.service.import_license(db, token, str(uuid4()), stage=True)
        async with self.sessions() as db:
            self.assertEqual((await self.service.load_license(db))['sequence'], 2)
        await asyncio.sleep(max(0, (boundary - datetime.now(timezone.utc)).total_seconds()) + .05)
        with self.assertRaises(LicenseError) as exc:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(exc.exception.code, 'LICENSE_EXPIRED')
        await asyncio.sleep(1.05)
        async with self.sessions() as db:
            self.assertEqual((await self.service.load_license(db))['sequence'], 3)
            self.assertIsNone((await db.execute(self.text('SELECT 1 FROM installation_license_pending'))).first())

    async def test_signed_revocation_denies_read_write_and_reimport(self):
        from app.licensing import revocation
        from app.licensing.codec import LicenseError
        notice = {k:self.codec.payload[k] for k in ('license_id','organization_id','customer_id','machine_id')}
        notice.update(version=1, revoked_at='2026-01-01T00:00:00Z')
        token=revocation.sign(notice,self.codec.key,'test')
        with patch.object(self.lifecycle, 'current_machine_id', return_value=self.codec.payload['machine_id']):
            async with self.sessions() as db: await self.lifecycle.import_revocation(db, token, str(uuid4()))
        with self.assertRaises(LicenseError) as exc:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(exc.exception.code,'LICENSE_REVOKED')
        with self.assertRaises(LicenseError):
            async with self.sessions() as db: await self.service.import_license(db,self.codec.token(),str(uuid4()))
        self.enforcement.register_insert_verification(self.sync)
        with self.assertRaises(LicenseError), self.sync.begin() as conn: conn.exec_driver_sql('INSERT INTO assets VALUES (1)')
        self.codec.payload.update(sequence=2,license_id=str(uuid4()))
        async with self.sessions() as db: await self.service.import_license(db,self.codec.token(),str(uuid4()))
        async with self.sessions() as db: self.assertEqual((await self.service.load_license(db))['sequence'],2)

    async def test_installation_pin_history_rollback_and_clock(self):
        from app.licensing.codec import LicenseError
        original=self.codec.token()
        self.codec.payload.update(sequence=2, license_id=str(uuid4()), customer_id='different-customer')
        with self.assertRaises(LicenseError) as exc:
            async with self.sessions() as db: await self.service.import_license(db,self.codec.token(),str(uuid4()))
        self.assertEqual(exc.exception.code,'LICENSE_INSTALLATION_MISMATCH')
        self.codec.payload['customer_id']='customer'
        async with self.sessions() as db: await self.service.import_license(db,self.codec.token(),str(uuid4()))
        with self.sync.begin() as conn: conn.execute(self.text('UPDATE installation_license SET token=:token, sequence=1'), {'token':original})
        with self.assertRaises(LicenseError) as exc:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(exc.exception.code,'LICENSE_STORAGE_INVALID')
        with self.sync.begin() as conn: conn.exec_driver_sql("UPDATE installation_license_state SET last_observed_at=clock_timestamp()+interval '1 hour'")
        with self.assertRaises(LicenseError) as exc:
            async with self.sessions() as db: await self.service.load_license(db)
        self.assertEqual(exc.exception.code,'LICENSE_CLOCK_ROLLBACK')

    async def test_truncate_and_readiness(self):
        from sqlalchemy.exc import DBAPIError
        from app.licensing.readiness import check_schema
        async with self.sessions() as db: await check_schema(db)
        with self.assertRaises(DBAPIError), self.sync.begin() as conn: conn.exec_driver_sql('TRUNCATE assets')
        with self.sync.begin() as conn: conn.exec_driver_sql("UPDATE installation_license_usage SET used=2 WHERE resource='assets'")
        with self.assertRaises(RuntimeError):
            async with self.sessions() as db: await check_schema(db)


    async def test_least_privilege_role_and_trigger_owned_counter(self):
        from sqlalchemy.exc import DBAPIError
        from app.licensing.readiness import check_runtime_role
        with self.sync.begin() as conn:
            conn.exec_driver_sql("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='release_quota_test') THEN CREATE ROLE release_quota_test NOLOGIN; END IF; END $$")
            conn.exec_driver_sql('REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO release_quota_test')
            conn.exec_driver_sql('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO release_quota_test; REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON installation_license_usage FROM release_quota_test')
        async with self.sessions() as db:
            await db.execute(self.text('SET LOCAL ROLE release_quota_test'))
            await check_runtime_role(db)
        with self.sync.begin() as conn:
            conn.exec_driver_sql('SET LOCAL ROLE release_quota_test')
            conn.exec_driver_sql('INSERT INTO assets VALUES(1)')
            self.assertEqual(conn.exec_driver_sql("SELECT used FROM installation_license_usage WHERE resource='assets'").scalar_one(),1)
        for statement in ('ALTER TABLE assets DISABLE TRIGGER ALL','TRUNCATE assets',"UPDATE installation_license_usage SET used=0"):
            with self.assertRaises(DBAPIError), self.sync.begin() as conn:
                conn.exec_driver_sql('SET LOCAL ROLE release_quota_test')
                conn.exec_driver_sql(statement)
