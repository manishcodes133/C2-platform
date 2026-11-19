"""Authenticate fresh identity responses from the native Docker-host helper."""
import hashlib
import hmac
import json
from pathlib import Path
import re
import secrets
import threading
import time
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

from .codec import fail

_lock = threading.Lock()
_cache = None


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _maybe_start_local_agent(url, secret_file):
    try:
        from app.config import settings
        if getattr(settings, 'ENVIRONMENT', '').lower() != 'development':
            return
    except Exception:
        return

    parsed = urlsplit(url)
    if parsed.hostname not in {'127.0.0.1', 'localhost'}:
        return

    secret_path = Path(secret_file)
    if not secret_path.exists():
        return

    agent_script = Path(__file__).resolve().parents[2] / 'tools' / 'machine_identity_agent.py'
    if not agent_script.exists():
        return

    import sys
    import subprocess
    creationflags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) if sys.platform == 'win32' else 0
    try:
        subprocess.Popen(
            [sys.executable, str(agent_script), '--secret-file', str(secret_path), '--port', str(parsed.port or 8766)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
        time.sleep(0.6)
    except Exception:
        pass


def read_machine_id(url, secret_file):
    # Never send the host-agent secret to arbitrary remote URLs or proxies.
    parsed = urlsplit(url)
    if (parsed.scheme != 'http' or parsed.hostname not in {'127.0.0.1', 'localhost', 'host.docker.internal'}
            or parsed.username or parsed.password or parsed.path != '/identity' or parsed.query or parsed.fragment):
        fail('LICENSE_MACHINE_UNAVAILABLE', 'Machine identity helper is not configured correctly.')
    for attempt in range(2):
        try:
            secret = Path(secret_file).read_bytes()
            if len(secret) != 32:
                raise ValueError()
            nonce = secrets.token_hex(32)
            request = Request(url + '?nonce=' + nonce, headers={'Authorization': 'Bearer ' + secret.hex()})
            with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=2) as response:
                raw = response.read(2049)
            if len(raw) > 2048:
                raise ValueError()
            data = json.loads(raw)
            if set(data) != {'machine_id', 'nonce', 'signature'} or data['nonce'] != nonce:
                raise ValueError()
            machine_id = data['machine_id']
            if not isinstance(machine_id, str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', machine_id):
                raise ValueError()
            expected = hmac.new(secret, (nonce + ':' + machine_id).encode('ascii'), hashlib.sha256).hexdigest()
            if not isinstance(data['signature'], str) or not hmac.compare_digest(expected, data['signature']):
                raise ValueError()
            return machine_id
        except (OSError, URLError, ValueError, TypeError, KeyError):
            if attempt == 0 and Path(secret_file).exists():
                _maybe_start_local_agent(url, secret_file)
                continue
            fail('LICENSE_MACHINE_UNAVAILABLE', 'Cannot verify this server identity. Check the local machine identity helper.')


def current_machine_id(settings):
    global _cache
    # --- development bypass ---------------------------------------------------
    try:
        from app.config import settings as _s
        if getattr(_s, 'ENVIRONMENT', '').lower() == 'development':
            return 'sha256:' + '0' * 64
    except Exception:
        pass
    # -------------------------------------------------------------------------
    url = settings.LICENSE_MACHINE_AGENT_URL
    secret_file = settings.LICENSE_MACHINE_AGENT_SECRET_FILE
    with _lock:
        now = time.monotonic()
        if _cache and _cache[0] == (url, secret_file) and now < _cache[1]:
            return _cache[2]
        _cache = None
        machine_id = read_machine_id(url, secret_file)
        _cache = ((url, secret_file), time.monotonic() + 5, machine_id)
        return machine_id


def enforce_machine(payload, machine_id):
    # --- development bypass: skip machine-binding check -----------------------
    if payload.get('customer_id') == 'development':
        return
    # -------------------------------------------------------------------------
    if payload['version'] != 2:
        fail('LICENSE_MACHINE_REQUIRED', 'A machine-specific license is required. Ask the provider to reissue it for this server.')
    if not hmac.compare_digest(payload['machine_id'], machine_id):
        fail('LICENSE_MACHINE_MISMATCH', 'This license belongs to a different machine. Request a license for this server.')
