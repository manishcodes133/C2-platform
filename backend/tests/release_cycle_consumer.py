"""Disposable cross-project consumer, invoked by ILM's opt-in integration test."""
import json
import sys
import time
from unittest.mock import patch
from datetime import datetime, timezone
from test_release_routes import RegisteredRouteTests

def main():
    data=json.loads(sys.stdin.read())
    RegisteredRouteTests.setUpClass()
    test=RegisteredRouteTests();test.setUp()
    from app.config import settings
    from app.licensing import service,lifecycle
    from app.licensing.codec import timestamp
    settings.LICENSE_PUBLIC_KEYS={'test':data['public_key']}
    settings.LICENSE_ORGANIZATION_ID='DYNASOFT'
    with patch.object(service,'current_machine_id',return_value=data['machine_id']),patch.object(lifecycle,'current_machine_id',return_value=data['machine_id']):
        session_token=test.login()
        c=test.client
        def request(path,token):
            response=c.post(path,json={'token':token})
            assert response.status_code==200,(path,response.status_code,response.text)
            return response.json()
        first=request('/licensing/import',data['first'])['license']
        assert c.get('/system/dlq').status_code==200
        request('/licensing/stage',data['second'])
        assert c.get('/licensing/status').json()['license']['sequence']==1
        expiry=timestamp(first['expires_at'])
        time.sleep(max(0,(expiry-datetime.now(timezone.utc)).total_seconds())+.02)
        response=c.get('/system/dlq')
        assert response.status_code==403,response.text
        assert response.json()['code']=='LICENSE_EXPIRED',response.text
        time.sleep(1.2)
        status=c.get('/licensing/status')
        assert status.json()['valid'] and status.json()['license']['sequence']==2,status.text
        assert c.get('/system/dlq').status_code==200
        assert c.post('/licensing/authorize/tracking').status_code==200
        ticket=c.post('/api/vms/media-ticket',json={'path':'camera_1'})
        assert ticket.status_code==200,ticket.text
        assert c.post('/api/vms/media-authorize',json={'id':'00000000-0000-0000-0000-000000000001','protocol':'webrtc','path':'camera_1','action':'read','token':ticket.json()['token']}).status_code==200
        from pathlib import Path
        import os
        sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'microservices/src'))
        os.environ['TRACKFIT_DATABASE_URL']=os.environ['DATABASE_URL']
        os.environ['C2_AUTHORIZATION_URL']='http://c2-test/licensing/authorize/tracking'
        from microservices.trackfit.main import app as trackfit_app
        from microservices.trackfit.api import location
        from microservices.trackfit.core import security as trackfit_security
        from fastapi.testclient import TestClient
        from types import SimpleNamespace
        from unittest.mock import AsyncMock
        from urllib.error import HTTPError
        import io
        class Bridge:
            def open(self,request,timeout):
                result=c.post('/licensing/authorize/tracking',headers={'Authorization':request.get_header('Authorization')})
                if result.status_code!=200: raise HTTPError(request.full_url,result.status_code,'denied',{},None)
                class Reply(io.BytesIO):
                    status=200
                    def geturl(self):return request.full_url
                return Reply(result.content)
        async def no_db():yield None
        trackfit_app.dependency_overrides[location.get_db]=no_db
        downstream=TestClient(trackfit_app)
        bridge_patch=patch.object(trackfit_security,'build_opener',return_value=Bridge());bridge_patch.start()
        save_patch=patch.object(location,'save_location',new=AsyncMock(return_value=SimpleNamespace(id='test-location')));save=save_patch.start()
        body={'latitude':1.0,'longitude':2.0,'timestamp':datetime.now(timezone.utc).isoformat(),'trackingStatus':'ACTIVE'}
        positive=downstream.post('/api/v1/locations',json=body,headers={'Authorization':'Bearer '+session_token})
        assert positive.status_code==200,positive.text
        request('/licensing/revocations/import',data['revocation'])
        response=c.get('/system/dlq')
        assert response.status_code==403 and response.json()['code']=='LICENSE_REVOKED',response.text
        assert c.post('/licensing/authorize/tracking').status_code==403
        assert downstream.post('/api/v1/locations',json=body,headers={'Authorization':'Bearer '+session_token}).status_code==403
        assert save.await_count==1
        save_patch.stop();bridge_patch.stop();downstream.close()
        assert c.post('/licensing/import',json={'token':data['first']}).status_code==403
        assert c.get('/licensing/catalog').status_code==200
    RegisteredRouteTests.tearDownClass()
    print('CROSS_PROJECT_CYCLE_PASS')

if __name__=='__main__':main()
