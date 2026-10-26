"""Encrypted PostgreSQL configuration; consumed by every worker at startup."""
import base64
import hashlib
import json
import os
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet
from sqlalchemy.engine import URL, make_url


def config_path():
    return Path(os.environ.get('C2_DATABASE_CONFIG_DIR', str(Path(__file__).resolve().parents[2] / 'database-config'))) / 'settings.enc'


def cipher(secret):
    if len(secret) < 32:
        raise ValueError('Database configuration requires a session secret of at least 32 characters')
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(('c2-database-v1:' + secret).encode()).digest()))


def read_saved(secret):
    path = config_path()
    return json.loads(cipher(secret).decrypt(path.read_bytes())) if path.exists() else None


def write_saved(secret, values):
    data = cipher(secret).encrypt(json.dumps(values).encode())
    path = config_path()
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, name = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as output:
            output.write(data)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def database_url(values, driver):
    return URL.create(driver, username=values['username'], password=values['password'],
                      host=values['host'], port=values['port'], database=values['database'],
                      query={'ssl': values['sslmode']} if driver.endswith('asyncpg') else {'sslmode': values['sslmode']})


def deployment_values(settings):
    url = make_url(settings.SYNC_DATABASE_URL or settings.DATABASE_URL)
    return dict(host=url.host or 'localhost', port=url.port or 5432, database=url.database or '',
                username=url.username or '', password=url.password or '',
                sslmode=url.query.get('sslmode', url.query.get('ssl', 'prefer')))


def apply_saved(settings):
    values = read_saved(settings.SECRET_KEY)
    if values:
        settings.DATABASE_URL = database_url(values, 'postgresql+asyncpg').render_as_string(hide_password=False)
        settings.SYNC_DATABASE_URL = database_url(values, 'postgresql+psycopg2').render_as_string(hide_password=False)
