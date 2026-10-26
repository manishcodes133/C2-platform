# """Per-asset map appearance, persisted in the installation configuration volume."""
# import base64
# import json
# import os
# import struct
# import tempfile
# from pathlib import Path
# from pydantic import BaseModel, Field, field_validator


# class AssetAppearance(BaseModel):
#     color: str | None = Field(default=None, pattern=r'^#[0-9a-fA-F]{6}$')
#     icon: str | None = Field(default=None, max_length=90000)

#     @field_validator('icon')
#     @classmethod
#     def validate_icon(cls, value):
#         if value is None:
#             return value
#         prefix = 'data:image/png;base64,'
#         if not value.startswith(prefix):
#             raise ValueError('Icon must be a PNG image')
#         try:
#             data = base64.b64decode(value[len(prefix):], validate=True)
#             if len(data) > 65536 or data[:8] != b'\x89PNG\r\n\x1a\n' or data[12:16] != b'IHDR':
#                 raise ValueError()
#             width, height = struct.unpack('>II', data[16:24])
#             if not (1 <= width <= 512 and 1 <= height <= 512):
#                 raise ValueError()
#         except (ValueError, struct.error):
#             raise ValueError('Use a PNG up to 64 KB and 512 × 512 pixels') from None
#         return value


# def root():
#     return Path(os.environ.get('C2_AUTH_CONFIG_DIR', '/app/auth-config'))


# def read_appearances():
#     path = root() / 'asset-appearance.json'
#     return json.loads(path.read_text()) if path.exists() else {}


# def save_appearance(asset_id, value):
#     import fcntl
#     root().mkdir(parents=True, exist_ok=True)
#     with (root() / 'asset-appearance.lock').open('a') as lock:
#         fcntl.flock(lock, fcntl.LOCK_EX)
#         values = read_appearances()
#         if value.color is None and value.icon is None:
#             values.pop(str(asset_id), None)
#         else:
#             values[str(asset_id)] = value.model_dump()
#         fd, name = tempfile.mkstemp(dir=root())
#         try:
#             with os.fdopen(fd, 'w') as out:
#                 json.dump(values, out)
#                 out.flush()
#                 os.fsync(out.fileno())
#             os.replace(name, root() / 'asset-appearance.json')
#         finally:
#             if os.path.exists(name):
#                 os.unlink(name)
#     return value
