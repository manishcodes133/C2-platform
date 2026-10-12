"""Configuration validation; no provider network calls or credentials in status."""
import importlib.util
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID


def _origin(value):
    url = urlsplit(value)
    if (any(c.isspace() or c == '\\' for c in value)
            or url.scheme != 'https' or not url.hostname or url.username or url.password
            or url.path not in ('', '/') or url.query or url.fragment):
        raise ValueError('SSO URLs must be HTTPS origins without paths or credentials')
    _ = url.port  # Reject malformed/out-of-range ports as well.
    return value.rstrip('/')


def validate_sso_config(config):
    for name in ('ENTRA_USER_OBJECT_IDS', 'WINDOWS_USER_PRINCIPALS'):
        normalized = {}
        for user_id, external_id in getattr(config, name).items():
            user_id = str(UUID(user_id))
            external_id = external_id.strip()
            if name == 'ENTRA_USER_OBJECT_IDS':
                external_id = str(UUID(external_id))
            elif (not external_id or '@' not in external_id
                  or len(external_id) > 512 or any(ord(c) < 33 for c in external_id)):
                raise ValueError('Windows links require a full Kerberos principal, user@REALM')
            if user_id in normalized or external_id in normalized.values():
                raise ValueError('SSO identity links must be unique')
            normalized[user_id] = external_id
        setattr(config, name, normalized)
    if config.ENTRA_TENANT_ID:
        config.ENTRA_TENANT_ID = str(UUID(config.ENTRA_TENANT_ID))
    if config.ENTRA_CLIENT_ID:
        config.ENTRA_CLIENT_ID = str(UUID(config.ENTRA_CLIENT_ID))
    for name in ('SSO_PUBLIC_API_URL', 'SSO_FRONTEND_URL'):
        if getattr(config, name):
            setattr(config, name, _origin(getattr(config, name)))
    if config.ENTRA_ENABLED or config.WINDOWS_SSO_ENABLED:
        if not config.SSO_PUBLIC_API_URL or not config.SSO_FRONTEND_URL:
            raise ValueError('SSO requires public API and frontend HTTPS origins')
        if config.SSO_FRONTEND_URL not in config.BACKEND_CORS_ORIGINS:
            raise ValueError('SSO frontend must be an explicitly allowed browser origin')
        if urlsplit(config.SSO_PUBLIC_API_URL).hostname != urlsplit(config.SSO_FRONTEND_URL).hostname:
            raise ValueError('SSO API and frontend must share a hostname for session/CSRF cookies')
        if config.ACCESS_TOKEN_COOKIE_SECURE is False:
            raise ValueError('SSO requires secure session cookies')
        config.ACCESS_TOKEN_COOKIE_SECURE = True
        if not config.REDIS_URL:
            raise ValueError('SSO requires Redis for single-use login transactions')
    if config.ENTRA_ENABLED:
        if not config.ENTRA_TENANT_ID or not config.ENTRA_CLIENT_ID:
            raise ValueError('Entra requires tenant and client UUIDs')
        if not config.ENTRA_CLIENT_SECRET_FILE or not Path(config.ENTRA_CLIENT_SECRET_FILE).is_file():
            raise ValueError('Entra requires a mounted client secret file')
        if not Path(config.ENTRA_CLIENT_SECRET_FILE).read_text().strip():
            raise ValueError('Entra client secret file is empty')
    if config.WINDOWS_SSO_ENABLED:
        if not config.WINDOWS_SERVICE_PRINCIPAL.startswith('HTTP/') or '@' not in config.WINDOWS_SERVICE_PRINCIPAL:
            raise ValueError('Windows SSO requires HTTP/hostname@REALM service principal')
        if not config.WINDOWS_KEYTAB_FILE or not Path(config.WINDOWS_KEYTAB_FILE).is_file():
            raise ValueError('Windows SSO requires a mounted keytab')
        if importlib.util.find_spec('gssapi') is None:
            raise ValueError('Windows SSO requires the gssapi runtime')


def sso_status(config):
    return {
        'entra': {'enabled': config.ENTRA_ENABLED,
                  'configured': bool(config.SSO_PUBLIC_API_URL and config.SSO_FRONTEND_URL
                                     and config.ENTRA_TENANT_ID and config.ENTRA_CLIENT_ID
                                     and config.ENTRA_CLIENT_SECRET_FILE
                                     and Path(config.ENTRA_CLIENT_SECRET_FILE).is_file())},
        'windows': {'enabled': config.WINDOWS_SSO_ENABLED,
                    'configured': bool(config.SSO_PUBLIC_API_URL and config.SSO_FRONTEND_URL
                                       and config.WINDOWS_SERVICE_PRINCIPAL and config.WINDOWS_KEYTAB_FILE
                                       and Path(config.WINDOWS_KEYTAB_FILE).is_file())},
        'ldap': {'enabled': config.LDAP_ENABLED, 'configured': bool(config.LDAP_HOST)},
    }
