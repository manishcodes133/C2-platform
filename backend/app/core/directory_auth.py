"""Explicitly linked C2 accounts authenticated through a TLS-protected LDAP bind.

No directory password is stored. Existing C2 roles/activation remain authoritative.
The mapping uses immutable C2 UUIDs, never a user-supplied email or login name.
"""
import asyncio
import ssl
from contextlib import suppress


class DirectoryUnavailable(Exception):
    """Safe public failure; never contains server diagnostics or credentials."""


def directory_dn(user_id, config):
    # Accept a loaded User, retaining the legacy UUID configuration links.
    identity = getattr(user_id, "id", user_id)
    legacy = config.LDAP_USER_DNS.get(str(identity))
    if legacy is not None:
        return legacy
    if getattr(user_id, "auth_provider", None) == "ldap":
        return getattr(user_id, "directory_dn", None) or ""  # Fail closed.
    return None


def directory_session_key(user_id, config):
    dn = directory_dn(user_id, config)
    if dn is None:
        return None
    # Changing the provider, linked identity, or enabled state invalidates sessions.
    import json
    return json.dumps([config.LDAP_ENABLED, config.LDAP_HOST, config.LDAP_PORT,
                       config.LDAP_USE_STARTTLS, dn], separators=(",", ":"))


def _bind(dn, password, config):
    # Reject empty passwords before connecting: LDAP can treat them as an
    # unauthenticated bind. Whitespace is a valid password and is not trimmed.
    if not isinstance(password, str) or not password or "\x00" in password:
        return False
    if not config.LDAP_ENABLED or not dn:
        raise DirectoryUnavailable("Directory authentication unavailable")
    conn = None
    try:
        from ldap3 import Connection, Server, Tls, NONE, SIMPLE
        tls = Tls(validate=ssl.CERT_REQUIRED, ca_certs_file=config.LDAP_CA_CERT_FILE,
                  valid_names=[config.LDAP_HOST])
        server = Server(config.LDAP_HOST, port=config.LDAP_PORT,
                        use_ssl=not config.LDAP_USE_STARTTLS, tls=tls,
                        get_info=NONE, connect_timeout=config.LDAP_TIMEOUT_SECONDS)
        conn = Connection(server, user=dn, password=password, authentication=SIMPLE,
                          auto_referrals=False, read_only=True, raise_exceptions=False,
                          receive_timeout=config.LDAP_TIMEOUT_SECONDS)
        if config.LDAP_USE_STARTTLS:
            conn.open()
            if not conn.start_tls():
                raise DirectoryUnavailable("Directory authentication unavailable")
        if conn.bind():
            return True
        if (conn.result or {}).get("result") == 49:
            return False  # Invalid credentials, locked/disabled AD account, etc.
        raise DirectoryUnavailable("Directory authentication unavailable")
    except DirectoryUnavailable:
        raise
    except (ImportError, OSError, ValueError):
        raise DirectoryUnavailable("Directory authentication unavailable") from None
    except Exception:
        # LDAP library failures can contain DNs/server diagnostics. Never expose
        # their text through the HTTP response or log a connection object.
        raise DirectoryUnavailable("Directory authentication unavailable") from None
    finally:
        if conn is not None:
            with suppress(Exception):
                conn.unbind()


async def authenticate_directory(user_id, password, config):
    # Blocking LDAP socket operations must not block the FastAPI event loop.
    return await asyncio.to_thread(_bind, directory_dn(user_id, config), password, config)
