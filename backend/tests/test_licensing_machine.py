"""Machine binding, host-helper authentication and fail-closed behavior."""
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import types
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.licensing import machine
from app.licensing.codec import LicenseError, validate_payload
import test_licensing_codec as codec_tests

spec = importlib.util.spec_from_file_location('machine_agent_test', Path(__file__).resolve().parents[1]/'tools/machine_identity_agent.py')
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)


class MachineBindingTests(unittest.TestCase):
    def setUp(self):
        self.codec = codec_tests.LicenseCodecTests(); self.codec.setUp()

    def test_matching_hardware_accepts_signed_license(self):
        payload = self.codec.check()
        machine.enforce_machine(payload, self.codec.payload['machine_id'])

    def test_different_hardware_rejects_authentic_signature(self):
        with self.assertRaises(LicenseError) as error:
            machine.enforce_machine(self.codec.check(), 'sha256:' + 'b'*64)
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_MISMATCH')

    def test_signed_machine_field_cannot_be_modified(self):
        token = json.loads(self.codec.token())
        from app.licensing.codec import b64encode, canonical
        token['payload'] = b64encode(canonical(dict(self.codec.payload, machine_id='sha256:'+'b'*64)))
        with self.assertRaises(LicenseError) as error:
            self.codec.check(json.dumps(token))
        self.assertEqual(error.exception.code, 'LICENSE_SIGNATURE')

    def test_legacy_can_be_read_but_never_activated(self):
        payload = dict(self.codec.payload, version=1);payload.pop('machine_id')
        verified = self.codec.check(self.codec.token(payload))
        with self.assertRaises(LicenseError) as error:
            machine.enforce_machine(verified, self.codec.payload['machine_id'])
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_REQUIRED')

    def test_missing_or_malformed_machine_rejected(self):
        for value in ('', '*', 'sha256:'+'A'*64, 'sha256:'+'a'*63, None, True):
            with self.subTest(value=value), self.assertRaises(LicenseError):
                validate_payload(dict(self.codec.payload, machine_id=value))
        payload = dict(self.codec.payload);payload.pop('machine_id')
        with self.assertRaises(LicenseError):validate_payload(payload)

    def test_missing_helper_secret_fails_closed(self):
        with self.assertRaises(LicenseError) as error:
            machine.read_machine_id('http://127.0.0.1:8766/identity', '/nonexistent-agent-secret')
        self.assertEqual(error.exception.code, 'LICENSE_MACHINE_UNAVAILABLE')

    def test_no_arbitrary_secret_destination(self):
        for url in ('https://example.com/identity', 'http://example.com/identity',
                    'http://user@127.0.0.1/identity', 'http://127.0.0.1/other',
                    'http://127.0.0.1/identity?url=evil'):
            with self.subTest(url=url), self.assertRaises(LicenseError):
                machine.read_machine_id(url, '/unused')

    def test_cache_expiry_and_failed_refresh_never_reuse_identity(self):
        settings = types.SimpleNamespace(LICENSE_MACHINE_AGENT_URL='local', LICENSE_MACHINE_AGENT_SECRET_FILE='test')
        with patch.object(machine, '_cache', None), patch.object(machine.time, 'monotonic', return_value=0) as clock:
            with patch.object(machine, 'read_machine_id', return_value=self.codec.payload['machine_id']) as read:
                self.assertEqual(machine.current_machine_id(settings), self.codec.payload['machine_id'])
                clock.return_value = 4
                machine.current_machine_id(settings)
                self.assertEqual(read.call_count, 1)
                clock.return_value = 6
                read.side_effect = LicenseError('LICENSE_MACHINE_UNAVAILABLE', 'offline')
                with self.assertRaises(LicenseError):machine.current_machine_id(settings)
                self.assertIsNone(machine._cache)

    def test_changed_local_secret_configuration_does_not_use_cached_host(self):
        settings = types.SimpleNamespace(LICENSE_MACHINE_AGENT_URL='new', LICENSE_MACHINE_AGENT_SECRET_FILE='test')
        with patch.object(machine, '_cache', (('old','test'),float('inf'),'old-id')):
            with patch.object(machine, 'read_machine_id', return_value=self.codec.payload['machine_id']) as read:
                machine.current_machine_id(settings)
                read.assert_called_once()


class HostHelperTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory();self.addCleanup(self.directory.cleanup)
        self.secret = bytes(range(32));self.machine_id='sha256:'+'a'*64
        self.path=Path(self.directory.name)/'agent.key';self.path.write_bytes(self.secret)
        self.server=agent.make_server(self.secret,self.machine_id,0)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.addCleanup(self.server.server_close);self.addCleanup(self.server.shutdown)
        self.url='http://127.0.0.1:'+str(self.server.server_port)+'/identity'

    def test_authenticated_challenge_response(self):
        self.assertEqual(machine.read_machine_id(self.url,self.path),self.machine_id)

    def test_wrong_agent_secret_rejected(self):
        self.path.write_bytes(b'x'*32)
        with self.assertRaises(LicenseError):machine.read_machine_id(self.url,self.path)

    def test_browser_origin_and_missing_auth_denied(self):
        for headers in ({},{'Authorization':'Bearer '+self.secret.hex(),'Origin':'http://localhost:3000'}):
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(self.url+'?nonce='+'a'*64,headers=headers))
            self.assertEqual(error.exception.code,403)

    def test_replay_or_forged_signature_denied(self):
        for response in ({'machine_id':self.machine_id,'nonce':'a'*64,'signature':'a'*64},
                         {'machine_id':self.machine_id,'nonce':'b'*64,'signature':'a'*64}):
            opener=types.SimpleNamespace(open=lambda *a,**k:io.BytesIO(json.dumps(response).encode()))
            with patch.object(machine,'build_opener',return_value=opener),patch.object(machine.secrets,'token_hex',return_value='a'*64):
                with self.assertRaises(LicenseError):machine.read_machine_id(self.url,self.path)

    def test_hardware_uuid_stable_and_not_returned_raw(self):
        raw='11111111-2222-3333-4444-555555555555'
        with patch.object(agent.platform,'system',return_value='Windows'),patch.object(agent.subprocess,'run',return_value=types.SimpleNamespace(stdout=raw)):
            first=agent.hardware_identity();second=agent.hardware_identity()
        self.assertEqual(first,second);self.assertRegex(first,r'^sha256:[0-9a-f]{64}$');self.assertNotIn(raw,first)

    def test_replaced_machine_changes_id(self):
        with patch.object(agent.platform,'system',return_value='Windows'),patch.object(agent.subprocess,'run') as run:
            run.return_value=types.SimpleNamespace(stdout='11111111-2222-3333-4444-555555555555');first=agent.hardware_identity()
            run.return_value=types.SimpleNamespace(stdout='21111111-2222-3333-4444-555555555555');second=agent.hardware_identity()
        self.assertNotEqual(first,second)

    def test_unusable_hardware_uuid_denied(self):
        for raw in ('00000000-0000-0000-0000-000000000000','ffffffff-ffff-ffff-ffff-ffffffffffff','bad'):
            with patch.object(agent.platform,'system',return_value='Windows'),patch.object(agent.subprocess,'run',return_value=types.SimpleNamespace(stdout=raw)):
                with self.assertRaises(ValueError):agent.hardware_identity()


if __name__ == '__main__':
    unittest.main()
