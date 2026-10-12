"""Encrypted, versioned administrator overrides for organization authentication."""
import base64
import hashlib
import json
import os
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.config import settings as deployment_settings
from app.core.sso_config import validate_sso_config, sso_status


class ProviderValues(BaseModel):
    model_config = ConfigDict(extra='forbid')
    SSO_PUBLIC_API_URL: str = Field(default='', max_length=300)
    SSO_FRONTEND_URL: str = Field(default='', max_length=300)
    SSO_SESSION_MAX_MINUTES: int = Field(default=15, ge=1, le=60)
    ENTRA_ENABLED: bool = False
    ENTRA_TENANT_ID: str = Field(default='', max_length=100)
    ENTRA_CLIENT_ID: str = Field(default='', max_length=100)
    ENTRA_USER_OBJECT_IDS: dict[str, str] = Field(default_factory=dict, max_length=10000)
    WINDOWS_SSO_ENABLED: bool = False
    WINDOWS_SERVICE_PRINCIPAL: str = Field(default='', max_length=512)
    WINDOWS_USER_PRINCIPALS: dict[str, str] = Field(default_factory=dict, max_length=10000)
    LDAP_ENABLED: bool = False
    LDAP_HOST: str = Field(default='', max_length=253)
    LDAP_PORT: int = Field(default=636, ge=1, le=65535)
    LDAP_USE_STARTTLS: bool = False
    LDAP_TIMEOUT_SECONDS: int = Field(default=5, ge=1, le=30)
    LDAP_SESSION_MAX_MINUTES: int = Field(default=15, ge=1, le=60)


class ConfigurationUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: str = Field(max_length=36)
    values: ProviderValues
    # Omission preserves credentials; the UI never receives their contents.
    client_secret: str | None = Field(default=None, min_length=1, max_length=8192)
    keytab_base64: str | None = Field(default=None, min_length=1, max_length=350000)
    ldap_ca_pem: str | None = Field(default=None, min_length=1, max_length=262144)
    clear_credentials: list[str] = Field(default_factory=list, max_length=3)


_lock = threading.RLock()
_cache = None
_materialized = {}
CREDENTIAL_FIELDS = {'client_secret': 'ENTRA_CLIENT_SECRET_FILE',
                     'keytab_base64': 'WINDOWS_KEYTAB_FILE', 'ldap_ca_pem': 'LDAP_CA_CERT_FILE'}


def _root():
    return Path(os.environ.get('C2_AUTH_CONFIG_DIR', '/app/auth-config'))


def _cipher():
    key = hashlib.sha256(('c2-auth-configuration-v1:' + deployment_settings.SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def _document():
    path = _root() / 'settings.enc'
    if not path.exists():
        return {'revision': 'deployment', 'values': {}, 'credentials': {}}
    try:
        return json.loads(_cipher().decrypt(path.read_bytes()))
    except (InvalidToken, ValueError, OSError):
        raise HTTPException(503, 'Saved sign-in configuration cannot be read; restore it with the original session key') from None


def _credential_paths(document):
    revision = document['revision']
    if revision in _materialized:
        return _materialized[revision]
    result = {}
    credentials = document.get('credentials', {})
    if credentials:
        folder = Path(tempfile.mkdtemp(prefix='c2-auth-'))
        for name, content in credentials.items():
            if name not in CREDENTIAL_FIELDS:
                continue
            if content is None:
                result[CREDENTIAL_FIELDS[name]] = None
                continue
            path = folder / name
            data = base64.b64decode(content, validate=True) if name == 'keytab_base64' else content.encode()
            with path.open('xb') as output:
                os.chmod(path, 0o600)
                output.write(data)
            result[CREDENTIAL_FIELDS[name]] = str(path)
    _materialized[revision] = result
    return result


def effective_settings():
    global _cache
    with _lock:
        path = _root() / 'settings.enc'
        stamp = (str(path), path.stat().st_mtime_ns) if path.exists() else None
        if stamp is None:
            return deployment_settings
        if _cache is not None and _cache[0] == stamp:
            return _cache[1]
        document = _document()
        cfg = deployment_settings.model_copy(update={**document['values'], **_credential_paths(document)})
        _cache = (stamp, cfg)
        return cfg


class RuntimeSettings:
    def __getattr__(self, name):
        return getattr(effective_settings(), name)


auth_settings = RuntimeSettings()


def configuration_view():
    with _lock:
        document = _document()
        cfg = effective_settings()
        return {'revision': document['revision'],
                'values': {name: getattr(cfg, name) for name in ProviderValues.model_fields},
                'credentials': {name: bool(getattr(cfg, field) and Path(getattr(cfg, field)).is_file())
                                for name, field in CREDENTIAL_FIELDS.items()},
                'providers': sso_status(cfg), 'allowed_origins': deployment_settings.BACKEND_CORS_ORIGINS,
                'updated_at': document.get('updated_at'), 'updated_by': document.get('updated_by')}


def prepare(update, previous):
    credentials = dict(previous.get('credentials', {}))
    for name in update.clear_credentials:
        if name not in CREDENTIAL_FIELDS:
            raise ValueError('Unknown credential type')
        credentials[name] = None
    for name in CREDENTIAL_FIELDS:
        value = getattr(update, name)
        if value is not None:
            credentials[name] = value
    if update.keytab_base64 is not None:
        try:
            data = base64.b64decode(update.keytab_base64, validate=True)
        except ValueError:
            raise ValueError('Upload a valid binary keytab file') from None
        if not data.startswith(b'\x05\x02') or len(data) < 8:
            raise ValueError('Upload a version 2 Kerberos keytab file')
    if update.client_secret is not None and not update.client_secret.strip():
        raise ValueError('Client secret must not be blank')
    if update.ldap_ca_pem is not None:
        import ssl
        ssl.create_default_context(cadata=update.ldap_ca_pem)
    document = {'revision': str(uuid.uuid4()), 'values': update.values.model_dump(), 'credentials': credentials}
    cfg = deployment_settings.model_copy(update={**document['values'], **_credential_paths(document)})
    validate_sso_config(cfg)
    if cfg.WINDOWS_SSO_ENABLED:
        try:
            import gssapi
            principal = gssapi.Name(cfg.WINDOWS_SERVICE_PRINCIPAL, name_type=gssapi.NameType.kerberos_principal)
            gssapi.Credentials(name=principal, usage='accept', mechs=[gssapi.MechType.kerberos],
                               store={'keytab': cfg.WINDOWS_KEYTAB_FILE})
        except Exception:
            raise ValueError('The keytab does not provide credentials for the configured HTTP service principal') from None
    cfg.LDAP_HOST = cfg.LDAP_HOST.strip()
    if cfg.LDAP_HOST and (any(c in cfg.LDAP_HOST for c in '/:@ ') or any(c.isspace() for c in cfg.LDAP_HOST)):
        raise ValueError('LDAP host must be a DNS hostname without a scheme or port')
    if cfg.LDAP_ENABLED and not cfg.LDAP_HOST:
        raise ValueError('Set the LDAP server hostname before enabling directory sign-in')
    if cfg.LDAP_ENABLED and cfg.LDAP_CA_CERT_FILE and not Path(cfg.LDAP_CA_CERT_FILE).is_file():
        raise ValueError('The LDAP CA certificate is unavailable')
    # Store canonical identifiers/URLs, never arbitrary paths supplied by clients.
    document['values'] = {name: getattr(cfg, name) for name in ProviderValues.model_fields}
    return document


def save_configuration(update, actor):
    global _cache
    import fcntl
    with _lock:
        root = _root()
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        with (root / 'write.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            previous = _document()
            if update.revision != previous['revision']:
                raise HTTPException(409, 'Configuration changed in another session. Reload before saving.')
            try:
                document = prepare(update, previous)
            except (ValueError, OSError) as exc:
                # Only validation messages; provider responses and submitted values are not logged.
                raise HTTPException(422, str(exc) if isinstance(exc, ValueError) else 'Credential file could not be validated') from None
            document.update(updated_by=str(actor), updated_at=datetime.now(timezone.utc).isoformat())
            encrypted = _cipher().encrypt(json.dumps(document).encode())
            temporary = root / (document['revision'] + '.tmp')
            with temporary.open('xb') as output:
                os.chmod(temporary, 0o600)
                output.write(encrypted)
                output.flush(); os.fsync(output.fileno())
            os.replace(temporary, root / 'settings.enc')
            _cache = None
        return configuration_view()
