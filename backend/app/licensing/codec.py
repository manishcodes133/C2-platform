"""Strict, versioned Ed25519 license format, independent of application/DB imports."""
import base64
import json
import re
from datetime import datetime, timezone
from uuid import UUID

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

DOMAIN = b'C2-INSTALLATION-LICENSE-V1\x00'
DOMAIN_V2 = b'C2-INSTALLATION-LICENSE-V2\x00'
MAX_TOKEN_BYTES = 65536
FIELDS = {'version', 'license_id', 'sequence', 'organization_id', 'customer_id',
          'edition', 'starts_at', 'expires_at', 'max_assets', 'max_users', 'features', 'pages'}


class LicenseError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def fail(code, message):
    raise LicenseError(code, message)


def b64encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode('ascii')


def b64decode(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', value):
        fail('LICENSE_INVALID', 'Invalid license encoding.')
    try:
        raw = base64.b64decode(value + '=' * (-len(value) % 4), altchars=b'-_', validate=True)
    except ValueError:
        fail('LICENSE_INVALID', 'Invalid license encoding.')
    if b64encode(raw) != value:
        fail('LICENSE_INVALID', 'Non-canonical license encoding.')
    return raw


def _unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail('LICENSE_INVALID', 'Duplicate license field.')
        result[key] = value
    return result


def parse_json(raw):
    try:
        return json.loads(raw, object_pairs_hook=_unique_pairs,
                          parse_constant=lambda _: fail('LICENSE_INVALID', 'Invalid JSON number.'))
    except (ValueError, UnicodeError, RecursionError) as exc:
        if isinstance(exc, LicenseError):
            raise
        fail('LICENSE_INVALID', 'Malformed license JSON.')


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True,
                      allow_nan=False).encode('ascii')


def timestamp(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z', value):
        fail('LICENSE_INVALID', 'Dates must use UTC YYYY-MM-DDTHH:MM:SSZ.')
    try:
        return datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
    except ValueError:
        fail('LICENSE_INVALID', 'Invalid license date.')


def signature_domain(payload):
    return DOMAIN_V2 if payload.get('version') == 2 else DOMAIN


def validate_payload(payload):
    if not isinstance(payload, dict):
        fail('LICENSE_INVALID', 'Invalid license payload.')
    version = payload.get('version')
    if type(version) is not int or version not in (1, 2):
        fail('LICENSE_VERSION', 'Unsupported license version.')
    expected = FIELDS | {'machine_id'} if version == 2 else FIELDS
    if set(payload) != expected:
        fail('LICENSE_INVALID', 'Missing or unsupported license fields.')
    if version == 2 and (not isinstance(payload['machine_id'], str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', payload['machine_id'])):
        fail('LICENSE_INVALID', 'Machine ID must be the SHA-256 identifier from the target server.')
    try:
        if str(UUID(payload['license_id'])) != payload['license_id']:
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        fail('LICENSE_INVALID', 'License ID must be a canonical UUID.')
    for field in ('organization_id', 'customer_id', 'edition'):
        if not isinstance(payload[field], str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}', payload[field]):
            fail('LICENSE_INVALID', f'Invalid {field}.')
    for field in ('sequence', 'max_assets', 'max_users'):
        value = payload[field]
        if type(value) is not int or not (0 <= value <= 2147483647):
            fail('LICENSE_INVALID', f'{field} must be a nonnegative integer.')
    if payload['sequence'] < 1:
        fail('LICENSE_INVALID', 'Sequence must be positive.')
    if timestamp(payload['expires_at']) <= timestamp(payload['starts_at']):
        fail('LICENSE_INVALID', 'Expiration must follow the start date.')
    for field, pattern in [('features', r'[a-z][a-z0-9_.-]{0,127}'), ('pages', r'/[A-Za-z0-9/_-]*')]:
        values = payload[field]
        if not isinstance(values, list) or len(values) > 512:
            fail('LICENSE_INVALID', f'Invalid {field} list.')
        if any(not isinstance(x, str) or len(x) > 180 or not re.fullmatch(pattern, x) for x in values):
            fail('LICENSE_INVALID', f'Invalid {field} entry; wildcards are not supported.')
        if len(values) != len(set(values)):
            fail('LICENSE_INVALID', f'Duplicate {field} entries.')
    return payload


def verify(token, public_keys, organization_id, now=None, check_time=True):
    if not isinstance(token, str):
        fail('LICENSE_INVALID', 'License must be a string.')
    try:
        token_size = len(token.encode('utf-8'))
    except UnicodeError:
        fail('LICENSE_INVALID', 'Invalid license text encoding.')
    if token_size > MAX_TOKEN_BYTES:
        fail('LICENSE_INVALID', 'License exceeds the size limit.')
    envelope = parse_json(token)
    if not isinstance(envelope, dict) or set(envelope) != {'key_id', 'payload', 'signature'}:
        fail('LICENSE_INVALID', 'Invalid signed license envelope.')
    key_id = envelope['key_id']
    if not isinstance(key_id, str) or not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', key_id) or key_id not in public_keys:
        fail('LICENSE_KEY_UNKNOWN', 'License signing key is not trusted.')
    raw = b64decode(envelope['payload'])
    signature = b64decode(envelope['signature'])
    payload = validate_payload(parse_json(raw))
    try:
        Ed25519PublicKey.from_public_bytes(b64decode(public_keys[key_id])).verify(
            signature, signature_domain(payload) + key_id.encode('utf-8') + b'\x00' + raw)
    except (InvalidSignature, ValueError):
        fail('LICENSE_SIGNATURE', 'License signature verification failed.')
    if canonical(payload) != raw:
        fail('LICENSE_INVALID', 'Non-canonical license payload.')
    if not organization_id or payload['organization_id'] != organization_id:
        fail('LICENSE_ORGANIZATION', 'License belongs to a different organization.')
    if check_time:
        now = now or datetime.now(timezone.utc)
        if now < timestamp(payload['starts_at']):
            fail('LICENSE_NOT_STARTED', 'License is not active yet.')
        if now >= timestamp(payload['expires_at']):
            fail('LICENSE_EXPIRED', 'License has expired. Contact your license provider.')
    return payload
