"""Persistent configuration for an administrator-managed XYZ tile service."""
import json
import os
import re
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, Field, ConfigDict, model_validator


class OfflineMapConfig(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: str = Field(default='initial', max_length=36)
    enabled: bool = False
    url: str = Field(default='', max_length=1000)
    attribution: str = Field(default='Local map data', max_length=250)
    min_zoom: int = Field(default=0, ge=0, le=22)
    max_zoom: int = Field(default=18, ge=0, le=22)
    tms: bool = False
    arcgis_enabled: bool = False
    arcgis_api_key: str = Field(default='', max_length=4096)

    @model_validator(mode='after')
    def validate_config(self):
        if self.arcgis_enabled and not self.arcgis_api_key.strip():
            raise ValueError('An ArcGIS browser API key is required')
        if self.min_zoom > self.max_zoom:
            raise ValueError('Minimum zoom must not exceed maximum zoom')
        if '<' in self.attribution or '>' in self.attribution:
            raise ValueError('Attribution must be plain text')
        if self.url:
            parsed = urlsplit(self.url)
            relative = self.url.startswith('/tiles/') and not parsed.netloc
            if not relative and (parsed.scheme != 'https' or not parsed.hostname):
                raise ValueError('Use an HTTPS tile server or a /tiles/ path')
            if parsed.username or parsed.password or parsed.query or parsed.fragment or re.search(r'[\s\\]', self.url):
                raise ValueError('Tile URL must not contain credentials, query strings, fragments or whitespace')
            if not all(token in parsed.path for token in ('{z}', '{x}', '{y}')):
                raise ValueError('Tile URL needs {z}, {x} and {y} placeholders')
            if re.search(r'[{}]', self.url.replace('{z}', '').replace('{x}', '').replace('{y}', '')):
                raise ValueError('Only {z}, {x} and {y} placeholders are supported')
        elif self.enabled:
            raise ValueError('A tile URL is required before enabling offline maps')
        return self


def root():
    return Path(os.environ.get('C2_AUTH_CONFIG_DIR', '/app/auth-config'))


def read_config():
    path = root() / 'offline-maps.json'
    return OfflineMapConfig.model_validate_json(path.read_text()) if path.exists() else OfflineMapConfig()


def save_config(config):
    import fcntl
    root().mkdir(parents=True, exist_ok=True)
    with (root() / 'offline-maps.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if config.revision != read_config().revision:
            raise HTTPException(409, 'Configuration changed. Reload before saving.')
        config = config.model_copy(update={'revision': str(uuid.uuid4())})
        fd, name = tempfile.mkstemp(dir=root())
        try:
            with os.fdopen(fd, 'w') as out:
                out.write(config.model_dump_json())
                out.flush()
                os.fsync(out.fileno())
            os.replace(name, root() / 'offline-maps.json')
        finally:
            if os.path.exists(name):
                os.unlink(name)
        return config
