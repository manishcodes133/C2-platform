import base64
import copy
import json
from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization
from app.licensing.codec import DOMAIN, signature_domain, LicenseError, b64encode, canonical, verify, validate_payload
from app.licensing.catalog import permitted, validate_catalog, shared_message_allowed


class LicenseCodecTests(unittest.TestCase):
    def setUp(self):
        self.key = Ed25519PrivateKey.generate()
        public = self.key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.keys = {'test': b64encode(public)}
        self.payload = dict(version=2, machine_id='sha256:' + 'a' * 64, license_id=str(uuid4()), sequence=1, organization_id='test-org', customer_id='customer',
                            edition='enterprise', starts_at='2026-01-01T00:00:00Z', expires_at='2027-01-01T00:00:00Z',
                            max_assets=10, max_users=4, features=['assets'], pages=['/admin/assets'])
        self.now = datetime(2026, 6, 1, tzinfo=timezone.utc)

    def token(self, payload=None, raw=None):
        raw = raw if raw is not None else canonical(payload or self.payload)
        return json.dumps(dict(key_id='test', payload=b64encode(raw),
                               signature=b64encode(self.key.sign(signature_domain(payload or self.payload) + b'test\x00' + raw))))

    def check(self, token=None, **kwargs):
        return verify(token or self.token(), self.keys, kwargs.pop('organization_id', 'test-org'), kwargs.pop('now', self.now), **kwargs)

    def test_round_trip(self):
        self.assertEqual(self.check(), self.payload)

    def test_provider_signs_verifiable_license(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('license_provider_test', Path(__file__).resolve().parents[1] / 'tools/license_provider.py')
        provider = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(provider)
        self.assertEqual(self.check(provider.sign(self.payload, self.key, 'test')), self.payload)

    def test_payload_tamper(self):
        token = json.loads(self.token()); modified = dict(self.payload, max_assets=999)
        token['payload'] = b64encode(canonical(modified))
        with self.assertRaisesRegex(LicenseError, 'signature'): self.check(json.dumps(token))

    def test_wrong_key(self):
        self.keys['test'] = b64encode(bytes(32))
        with self.assertRaises(LicenseError): self.check()

    def test_unknown_key(self):
        self.keys.clear()
        with self.assertRaisesRegex(LicenseError, 'not trusted'): self.check()

    def test_wrong_organization(self):
        with self.assertRaisesRegex(LicenseError, 'different organization'): self.check(organization_id='another')

    def test_start_boundary(self):
        self.assertEqual(self.check(now=datetime(2026, 1, 1, tzinfo=timezone.utc)), self.payload)
        with self.assertRaisesRegex(LicenseError, 'not active'): self.check(now=datetime(2025, 12, 31, tzinfo=timezone.utc))

    def test_expiry_boundary(self):
        with self.assertRaisesRegex(LicenseError, 'expired'): self.check(now=datetime(2027, 1, 1, tzinfo=timezone.utc))

    def test_strict_limits(self):
        for value in (-1, True, 1.0, '10', None, 2147483648):
            with self.subTest(value=value), self.assertRaises(LicenseError): self.check(self.token(dict(self.payload, max_assets=value)))
        self.assertEqual(self.check(self.token(dict(self.payload, max_assets=0)))['max_assets'], 0)

    def test_unknown_fields_and_version(self):
        for payload in (dict(self.payload, extra=1), dict(self.payload, version=3), dict(self.payload, version=True)):
            with self.assertRaises(LicenseError): self.check(self.token(payload))

    def test_strict_dates(self):
        for value in ('2026-01-01', '2026-01-01T00:00:00+00:00', '2026-02-30T00:00:00Z'):
            with self.assertRaises(LicenseError): self.check(self.token(dict(self.payload, starts_at=value)))

    def test_duplicate_json_fields(self):
        raw = canonical(self.payload)[:-1] + b',"max_assets":999}'
        with self.assertRaisesRegex(LicenseError, 'Duplicate'): self.check(self.token(raw=raw))

    def test_invalid_encoding_and_size(self):
        for value in ('{}', 'null', '[]', 'x' * 65537, '{broken', '\ud800'):
            with self.assertRaises(LicenseError): self.check(value)
        envelope = json.loads(self.token()); envelope['signature'] += '='
        with self.assertRaises(LicenseError): self.check(json.dumps(envelope))

    def test_no_wildcards_or_duplicates(self):
        for values in (['*'], ['assets', 'assets']):
            with self.assertRaises(LicenseError): self.check(self.token(dict(self.payload, features=values)))

    def test_page_and_feature_both_required(self):
        self.assertTrue(permitted(self.payload, 'assets'))
        self.assertFalse(permitted(dict(self.payload, pages=[]), 'assets'))
        self.assertFalse(permitted(dict(self.payload, features=[]), 'assets'))
        self.assertFalse(permitted(self.payload, 'users'))

    def test_unknown_catalog(self):
        with self.assertRaises(LicenseError): validate_catalog(dict(self.payload, features=['new_unknown_module']))

    def test_mixed_socket_does_not_leak_other_modules(self):
        self.assertTrue(shared_message_allowed(self.payload, {'type': 'asset_created'}))
        self.assertFalse(shared_message_allowed(self.payload, {'type': 'radar_track'}))
        self.assertFalse(shared_message_allowed(self.payload, {'event': 'crfs_update'}))
        self.assertFalse(shared_message_allowed(self.payload, {'type': 'unknown_event'}))


if __name__ == '__main__':
    unittest.main()
