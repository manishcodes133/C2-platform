import asyncio
import json
import sys
from pathlib import Path
from datetime import date

# Add backend to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.modules.access_control.client import FaceChkClient, FaceChkError, FaceChkForbidden, FaceChkNotConfigured
from app.modules.access_control.config import settings

async def run_test():
    print("=" * 60)
    print("TESTING DEDICATED FACECHK PUBLIC API CLIENT FLOW")
    print("=" * 60)
    
    token_present = bool(settings.effective_public_api_token)
    print(f"FaceChk Public API Token Configured: {token_present}")
    if token_present:
        print(f"Token Length: {len(settings.effective_public_api_token)}")
    else:
        print("Note: FACECHK_PUBLIC_API_TOKEN is empty. Setting a test/mock check...")

    today = date.today().isoformat()
    try:
        async with FaceChkClient() as client:
            print(f"\n[1] Calling POST /api/public/detailed (start={today}, end={today})...")
            resp = await client.detailed_attendance(start_date=today, end_date=today, page=1)
            print("  -> Result: SUCCESS")
            print(f"  -> Message: {resp.get('message')}")
            rows = resp.get("data") or []
            print(f"  -> Records Returned: {len(rows)}")
            if rows:
                print(f"  -> Sample Record Keys: {list(rows[0].keys())}")
    except FaceChkNotConfigured as exc:
        print(f"  -> Expected Notice: {exc}")
    except FaceChkForbidden as exc:
        print(f"  -> 403 Forbidden: {exc}")
    except FaceChkError as exc:
        print(f"  -> Error: {exc}")
    except Exception as exc:
        print(f"  -> Unexpected error: {exc}")

if __name__ == "__main__":
    asyncio.run(run_test())
