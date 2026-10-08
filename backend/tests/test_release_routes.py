"""Run separately from codec tests: actual app, registered routes, real auth/DB.
RELEASE_ROUTE_DATABASE_URL must be a disposable loopback release_routes_test DB.
Hardware startup is never run. Redis storage is replaced by a deterministic test double.
"""
import asyncio
import os
import re
import socket
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

URL = os.environ.get('RELEASE_ROUTE_DATABASE_URL')
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@unittest.skipUnless(URL, 'Disposable registered-route database required')
class RegisteredRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from sqlalchemy.engine import make_url
        url = make_url(URL)
        if url.database != 'release_routes_test' or url.host != '127.0.0.1':
            raise RuntimeError('Refusing non-disposable database')
        os.environ.update(DATABASE_URL=url.set(drivername='postgresql+asyncpg').render_as_string(hide_password=False),
                          SYNC_DATABASE_URL=URL, SECRET_KEY='disposable-route-tests-only-not-a-live-secret',
                          ENVIRONMENT='development', REDIS_URL='redis://127.0.0.1:55999/0')
        original = socket.socket.connect
        def guarded(sock, address):
            if isinstance(address, tuple) and address[0] not in ('127.0.0.1','::1','localhost'):
                raise OSError('Hardware network prohibited by test')
            return original(sock, address)
        cls.network = patch.object(socket.socket, 'connect', guarded); cls.network.start()
        from app.main import app
        from app.models import User, Role, Permission, PasswordResetToken, role_permissions, role_inheritance
        from app.core.security import hash_password
        from app.database import engine
        from sqlalchemy import create_engine, text
        from app.database import AsyncSessionLocal
        from sqlalchemy.ext.asyncio import create_async_engine
        from sqlalchemy.pool import NullPool
        cls.async_engine=create_async_engine(os.environ['DATABASE_URL'],poolclass=NullPool)
        AsyncSessionLocal.configure(bind=cls.async_engine)
        cls.app, cls.text = app, staticmethod(text)
        cls.engine = create_engine(URL)
        with cls.engine.begin() as db:
            db.exec_driver_sql('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
            for table in (Role.__table__, Permission.__table__, User.__table__, PasswordResetToken.__table__, role_permissions, role_inheritance):
                table.create(db)
            db.exec_driver_sql('CREATE TABLE assets(id uuid PRIMARY KEY)')
            db.execute(text("INSERT INTO roles(id,name,level) VALUES(1,'ADMIN',1),(2,'OPERATOR',2)"))
            cls.admin, cls.operator = str(uuid4()), str(uuid4())
            for identity, role, name in ((cls.admin,1,'release-admin'),(cls.operator,2,'release-operator')):
                db.execute(text('INSERT INTO users(id,username,email,hashed_password,is_active,role_id,is_mobile_user) VALUES(CAST(:id AS uuid),:name,:email,:hash,true,:role,false)'),
                           dict(id=identity,name=name,email=name+'@example.invalid',hash=hash_password('DisposablePass123!'),role=role))
            db.execute(text((Path(__file__).resolve().parents[1]/'app/licensing/schema.sql').read_text()))
        class RedisDouble:
            def __init__(self): self.values={}
            def get(self,key): return self.values.get(key)
            def exists(self,key): return key in self.values
            def setex(self,key,ttl,value): self.values[key]=value
        cls.redis = RedisDouble()
        cls.redis_patch=patch('app.core.security._get_redis_client',return_value=cls.redis);cls.redis_patch.start()
        # No TestClient context: lifespan would launch physical device integrations.
        from fastapi.testclient import TestClient
        cls.client=TestClient(app)
        cls.client.headers['Origin']='http://localhost:3000'

    @classmethod
    def tearDownClass(cls):
        cls.client.close();cls.redis_patch.stop();cls.engine.dispose();cls.network.stop()

    def setUp(self):
        self.client.cookies.clear()
        self.client.headers.pop('X-CSRF-Token',None)
        with self.engine.begin() as db:
            db.execute(self.text('UPDATE users SET is_active=true,role_id=CASE WHEN id=CAST(:id AS uuid) THEN 1 ELSE 2 END'),{'id':self.admin})

    def login(self, username='release-admin'):
        response=self.client.post('/auth/login',json={'username':username,'password':'DisposablePass123!'})
        self.assertEqual(response.status_code,200,response.text)
        self.client.headers['X-CSRF-Token']=self.client.cookies['csrf_token']
        return response.json()['token']

    def test_all_registered_nonpublic_http_routes_require_authentication(self):
        from app.core.access_gate import PUBLIC
        checked=0
        for route in self.app.routes:
            for method in getattr(route,'methods',set()) or set():
                if method=='OPTIONS' or (route.path.rstrip('/') or '/',method) in PUBLIC: continue
                path=re.sub(r'\{[^}]+\}','00000000-0000-0000-0000-000000000001',route.path)
                response=self.client.request(method,path)
                self.assertEqual(response.status_code,401,(method,path,response.status_code,response.text[:100]))
                checked+=1
        self.assertGreater(checked,450)
        print('Authenticated boundary checked on',checked,'registered HTTP route/method pairs')

    def test_operational_alias_and_sockets_reject_anonymous(self):
        from starlette.websockets import WebSocketDisconnect
        for path in ('/system/health','/mode/set','/api/access-logs/1/details','/api/vms/mediamtx/paths'):
            method='POST' if path=='/mode/set' else 'GET'
            self.assertEqual(self.client.request(method,path).status_code,401)
        for path in ('/ws/alerts','/ws/assets','/ws/rf','/ws/vehicles'):
            with self.assertRaises(WebSocketDisconnect):
                with self.client.websocket_connect(path): pass

    def test_live_role_active_password_and_csrf(self):
        token=self.login()
        self.assertEqual(self.client.get('/licensing/catalog').status_code,200)
        self.assertEqual(self.client.post('/licensing/import',json={'token':'bad'},headers={'X-CSRF-Token':'wrong'}).status_code,403)
        self.assertEqual(self.client.post('/licensing/import',json={'token':'bad'},headers={'Origin':'http://localhost:3001'}).status_code,403)
        with self.engine.begin() as db: db.execute(self.text('UPDATE users SET role_id=2 WHERE id=CAST(:id AS uuid)'),{'id':self.admin})
        self.assertEqual(self.client.get('/licensing/catalog').status_code,403)
        with self.engine.begin() as db: db.execute(self.text('UPDATE users SET is_active=false WHERE id=CAST(:id AS uuid)'),{'id':self.admin})
        self.assertEqual(self.client.get('/auth/me').status_code,401)
        with self.engine.begin() as db: db.execute(self.text("UPDATE users SET is_active=true,hashed_password=hashed_password || 'changed' WHERE id=CAST(:id AS uuid)"),{'id':self.admin})
        self.assertEqual(self.client.get('/auth/me').status_code,401)
        from app.core.security import hash_password
        with self.engine.begin() as db: db.execute(self.text('UPDATE users SET hashed_password=:hash WHERE id=CAST(:id AS uuid)'),dict(id=self.admin,hash=hash_password('DisposablePass123!')))

    def test_password_recovery_never_exposes_token(self):
        with patch.dict(os.environ,{'RECOVERY_SMTP_HOST':'','RECOVERY_EMAIL_FROM':''}):
            response=self.client.post('/auth/password-reset/request',json={'identifier':'release-admin@example.invalid'})
        self.assertEqual(response.status_code,503,response.text)
        self.assertNotIn('token',response.json())

    def test_logout_revocation_and_store_outage(self):
        token=self.login()
        self.assertEqual(self.client.post('/auth/logout').status_code,200)
        self.assertEqual(self.client.get('/auth/me',headers={'Authorization':'Bearer '+token}).status_code,401)
        self.login()
        with patch('app.core.security._get_redis_client',return_value=None):
            self.assertEqual(self.client.get('/auth/me').status_code,401)

    def test_operator_cannot_use_unprotected_operational_routes(self):
        self.login('release-operator')
        for path in ('/system/health','/api/access-logs/1/details','/api/vms/mediamtx/paths','/licensing/catalog'):
            self.assertEqual(self.client.get(path).status_code,403,path)


    def test_mediamtx_control_callback_accepts_null_session_id(self):
        secret = 'disposable-media-control-secret-' + 'x' * 32
        data = {'id': None, 'action': 'api', 'user': 'c2-api', 'password': secret}
        with patch.dict(os.environ, {'MEDIAMTX_API_SECRET': secret}):
            self.assertEqual(self.client.post('/api/vms/media-authorize', json=data).status_code, 200)
            self.assertEqual(self.client.post('/api/vms/media-authorize', json={**data, 'password': 'wrong'}).status_code, 401)

    def test_media_ticket_scope_and_live_session(self):
        from unittest.mock import AsyncMock
        from app.modules.vms.api import media_security
        from app.core.security import _get_redis_client
        token=self.login()
        with patch.object(media_security,'require_capabilities',new=AsyncMock(return_value={})):
            # Licensing middleware is intentionally left active: missing license blocks minting.
            self.assertEqual(self.client.post('/api/vms/media-ticket',json={'path':'camera_1'}).status_code,403)
            from jose import jwt
            from app.config import settings
            claims=jwt.decode(token,settings.SECRET_KEY,algorithms=[settings.ALGORITHM])
            claims.update(token_use='media',media_path='camera_1',media_action='read')
            media=jwt.encode(claims,settings.SECRET_KEY,algorithm=settings.ALGORITHM)
            data={'id':str(uuid4()),'action':'read','protocol':'webrtc','path':'camera_1','token':media}
            self.assertEqual(self.client.post('/api/vms/media-authorize',json=data).status_code,200)
            self.assertEqual(self.client.post('/api/vms/media-authorize',json={**data,'path':'camera_2'}).status_code,403)
            self.assertEqual(self.client.post('/api/vms/media-authorize',json={**data,'action':'publish'}).status_code,403)
            self.assertEqual(self.client.post('/api/vms/media-authorize',json={**data,'token':token}).status_code,401)
            self.assertEqual(self.client.get('/licensing/catalog',headers={'Authorization':'Bearer '+media}).status_code,401)
            self.assertEqual(self.client.post('/auth/logout').status_code,200)
            self.assertEqual(self.client.post('/api/vms/media-authorize',json=data).status_code,401)

    def test_background_supervision_and_media_kick(self):
        from unittest.mock import AsyncMock
        from app.licensing import runtime
        from app.licensing.codec import LicenseError
        from app.modules.vms.services import media_watchdog
        async def scenario():
            state={'valid':False}; calls=[]
            async def guard(*args):
                if not state['valid']: raise LicenseError('LICENSE_REVOKED','revoked')
                return {}
            async def start(): calls.append('start')
            async def stop(): calls.append('stop')
            with patch.object(runtime,'require_capabilities',side_effect=guard):
                task=asyncio.create_task(runtime.supervise('test',('vms',),start,stop,interval=.01))
                await asyncio.sleep(.025); self.assertEqual(calls,[])
                state['valid']=True;await asyncio.sleep(.025);self.assertEqual(calls,['start'])
                state['valid']=False;await asyncio.sleep(.025);self.assertEqual(calls,['start','stop'])
                state['valid']=True;await asyncio.sleep(.025);self.assertEqual(calls,['start','stop','start'])
                task.cancel();await asyncio.gather(task,return_exceptions=True)
                self.assertEqual(calls[-1],'stop')
            import httpx
            identity=str(uuid4())
            class Client:
                kicked=[]
                async def get(self,*args,**kwargs):
                    return httpx.Response(200,json={'items':[{'id':identity,'path':'camera_1'}],'pageCount':1},request=httpx.Request('GET','http://test'))
                async def post(self,path):
                    self.kicked.append(path)
                    return httpx.Response(200,request=httpx.Request('POST','http://test'))
            client=Client()
            with patch.object(media_watchdog,'require_capabilities',side_effect=LicenseError('LICENSE_REVOKED','revoked')):
                await media_watchdog.sweep(client,None)
            self.assertEqual(client.kicked,['/v3/webrtc/sessions/kick/'+identity])
        asyncio.run(scenario())


    def test_radar_entry_points_require_capabilities_before_start(self):
        from app.licensing import runtime
        from app.licensing.codec import LicenseError
        from app.radar.tcp_server import start_radar_tcp_server
        from app.radar.simulator_client import start_simulator_client
        from app.radar.multi_simulator_client import start_multi_simulator_client
        from unittest.mock import AsyncMock
        async def scenario():
            with patch.object(runtime,'require_capabilities',new=AsyncMock(side_effect=LicenseError('LICENSE_REVOKED','revoked'))) as guard:
                for start in (start_radar_tcp_server,start_simulator_client,start_multi_simulator_client):
                    with self.assertRaises(LicenseError): await start()
                self.assertEqual(guard.await_count,3)
        asyncio.run(scenario())
