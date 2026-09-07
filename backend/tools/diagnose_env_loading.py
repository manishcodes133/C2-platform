import sys
import re
from pathlib import Path

# Add backend to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.modules.access_control.config import settings
from app.modules.access_control.client import FaceChkClient

print("=" * 60)
print("DIAGNOSING BACKEND FACECHK SETTINGS & HEADERS")
print("=" * 60)

env_path = Path(__file__).resolve().parent.parent / ".env"
print(f"Checking .env at: {env_path}")
if env_path.exists():
    lines = env_path.read_text(encoding="utf-8").splitlines()
    for line in lines:
        line_clean = line.strip()
        if not line_clean or line_clean.startswith("#"):
            continue
        if "=" in line_clean:
            k, v = line_clean.split("=", 1)
            k = k.strip()
            if "FACECHK" in k or "ACCESS" in k:
                val_present = bool(v.strip())
                val_len = len(v.strip())
                val_starts_with_bearer = v.strip().lower().startswith("bearer")
                print(f"  .env key '{k}': configured={val_present}, len={val_len}, starts_with_bearer={val_starts_with_bearer}")
else:
    print("  .env file does NOT exist!")

print("\nSettings Loaded in Python:")
print(f"  settings.facechk_base_url:          {settings.facechk_base_url}")
print(f"  settings.facechk_public_api_token:  configured={bool(settings.facechk_public_api_token)}, len={len(settings.facechk_public_api_token)}")
print(f"  settings.facechk_token:             configured={bool(settings.facechk_token)}, len={len(settings.facechk_token)}")
print(f"  settings.effective_public_api_token:configured={bool(settings.effective_public_api_token)}, len={len(settings.effective_public_api_token)}")
print(f"  settings.facechk_configured:        {settings.facechk_configured}")

async def check_client():
    async with FaceChkClient() as client:
        headers = client._headers()
        auth_header = headers.get("Authorization", "")
        # Safe check of header prefix
        print("\nClient Header Validation:")
        print(f"  Authorization header starts with: {auth_header[:15]}...")
        print(f"  Authorization header total len:   {len(auth_header)}")
        print(f"  Content-Type header:              {headers.get('content-type')}")

import asyncio
asyncio.run(check_client())
