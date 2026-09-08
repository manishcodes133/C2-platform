import sys
from pathlib import Path
from datetime import date

# Add backend to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.modules.access_control.config import settings
from app.modules.access_control.client import FaceChkClient, FaceChkForbidden, FaceChkError

print("=" * 60)
print("VERIFYING FACECHK PUBLIC API CLIENT REQUEST PATH")
print("=" * 60)

print(f"Base URL:                     {settings.facechk_base_url}")
print(f"FACECHK_PUBLIC_API_TOKEN configured: {bool(settings.facechk_public_api_token)}")
print(f"FACECHK_TOKEN configured:            {bool(settings.facechk_token)}")
print(f"Effective Token configured:          {bool(settings.effective_public_api_token)}")
print(f"Effective Token length:              {len(settings.effective_public_api_token)}")

# Verify auth mode
auth_mode = "PUBLIC_API_TOKEN"
print(f"FaceChk auth mode:                   {auth_mode}")

async def test_call():
    today = date.today().isoformat()
    async with FaceChkClient() as client:
        headers = client._headers()
        print(f"Headers sent:                        Authorization: bearer <len {len(headers['Authorization'])-7}>, Content-Type: {headers['content-type']}")
        print(f"Calling endpoint:                    POST {client._base_url}/api/public/detailed")
        try:
            resp = await client.detailed_attendance(start_date=today, end_date=today, page=1)
            print("Response:                            SUCCESS")
            print(f"Payload status:                      {resp.get('status')}")
            print(f"Payload status_code:                 {resp.get('status_code')}")
            print(f"Payload message:                     {resp.get('message')}")
            rows = resp.get("data") or []
            print(f"Records returned:                    {len(rows)}")
        except FaceChkForbidden as exc:
            print(f"Response:                            403 FORBIDDEN ({exc})")
        except FaceChkError as exc:
            print(f"Response:                            ERROR ({exc})")

import asyncio
asyncio.run(test_call())
