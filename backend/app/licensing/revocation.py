"""Portable signed revocations. Domain-separated from license entitlements."""
import re
from uuid import UUID

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .codec import b64decode, b64encode, canonical, parse_json, timestamp, fail, MAX_TOKEN_BYTES

DOMAIN = b'C2-LICENSE-REVOCATION-V1\x00'
FIELDS = {'version', 'license_id', 'organization_id', 'customer_id', 'machine_id', 'revoked_at'}


def validate(payload):
    if not isinstance(payload, dict) or set(payload) != FIELDS or type(payload['version']) is not int or payload['version'] != 1:
        fail('LICENSE_REVOCATION_INVALID', 'Invalid revocation payload')
    try:
        if str(UUID(payload['license_id'])) != payload['license_id']:
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        fail('LICENSE_REVOCATION_INVALID', 'Invalid revoked license identity')
    for name in ('organization_id', 'customer_id'):
        if not isinstance(payload[name], str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}', payload[name]):
            fail('LICENSE_REVOCATION_INVALID', 'Invalid installation identity')
    if not isinstance(payload['machine_id'], str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', payload['machine_id']):
        fail('LICENSE_REVOCATION_INVALID', 'Invalid machine identity')
    timestamp(payload['revoked_at'])
    return payload


def sign(payload, key, key_id):
    validate(payload)
    raw = canonical(payload)
    return canonical({'key_id': key_id, 'payload': b64encode(raw),
                      'signature': b64encode(key.sign(DOMAIN + key_id.encode() + b'\x00' + raw))}).decode()


def verify(token, keys, organization_id, machine_id):
    if not isinstance(token, str) or len(token.encode('utf-8')) > MAX_TOKEN_BYTES:
        fail('LICENSE_REVOCATION_INVALID', 'Invalid revocation size')
    envelope = parse_json(token)
    if not isinstance(envelope, dict) or set(envelope) != {'key_id', 'payload', 'signature'}:
        fail('LICENSE_REVOCATION_INVALID', 'Invalid revocation envelope')
    key_id = envelope['key_id']
    if not isinstance(key_id, str) or key_id not in keys or not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', key_id):
        fail('LICENSE_KEY_UNKNOWN', 'Revocation signer is not trusted')
    raw = b64decode(envelope['payload'])
    payload = validate(parse_json(raw))
    try:
        Ed25519PublicKey.from_public_bytes(b64decode(keys[key_id])).verify(
            b64decode(envelope['signature']), DOMAIN + key_id.encode() + b'\x00' + raw)
    except (ValueError, InvalidSignature):
        fail('LICENSE_SIGNATURE', 'Revocation signature verification failed')
    if canonical(payload) != raw:
        fail('LICENSE_REVOCATION_INVALID', 'Non-canonical revocation')
    if payload['organization_id'] != organization_id or payload['machine_id'] != machine_id:
        fail('LICENSE_ORGANIZATION', 'Revocation belongs to another installation')
    return payload
