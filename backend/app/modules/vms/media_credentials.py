"""Server-only MediaMTX management credential."""
import os
from pathlib import Path


def media_api_secret():
    path = os.environ.get('MEDIAMTX_API_SECRET_FILE')
    return Path(path).read_text(encoding='utf-8').strip() if path else os.environ.get('MEDIAMTX_API_SECRET', '')
