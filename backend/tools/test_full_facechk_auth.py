import asyncio
import json
import sys
from pathlib import Path

# Add backend to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.modules.access_control.client import FaceChkAuthManager, FaceChkClient, FaceChkForbidden, FaceChkError
from app.modules.access_control.config import settings

async def run_tests():
    print("=" * 60)
    print("FACECHK AUTHENTICATION & ACCESS CONTROL TEST SUITE")
    print("=" * 60)

    # ----------------------------------------------------
    # TEST 1: FaceChk AES Login
    # ----------------------------------------------------
    print("\n[TEST 1] Testing FaceChk AES-128-CBC Login...")
    if not (settings.facechk_username and settings.facechk_password):
        print("  -> FACECHK_USERNAME / FACECHK_PASSWORD not configured in .env")
        print("  -> Skipping direct login test; checking static token configuration...")
        login_passed = False
        token_obtained = False
        token_role = "UNKNOWN"
    else:
        try:
            token, role, exp_dt = await FaceChkAuthManager._perform_login(
                settings.facechk_username,
                settings.facechk_password,
                settings.facechk_login_type,
            )
            print("  -> FaceChk Login: PASS")
            print(f"  -> Fresh Token Obtained: YES (Length: {len(token)})")
            print(f"  -> Fresh Token Role: {role}")
            print(f"  -> Token Expiration: {exp_dt}")
            login_passed = True
            token_obtained = True
            token_role = role or "UNKNOWN"
        except Exception as exc:
            print(f"  -> FaceChk Login: FAIL ({exc})")
            login_passed = False
            token_obtained = False
            token_role = "UNKNOWN"

    # ----------------------------------------------------
    # TEST 2: Inspect Role & Upstream /api/public/detailed
    # ----------------------------------------------------
    print("\n[TEST 2 & 3] Testing /api/public/detailed with authenticated client...")
    detailed_passed = False
    is_403_resolved = False
    try:
        async with FaceChkClient() as client:
            resp = await client.detailed_attendance(start_date="2026-08-26", end_date="2026-08-26", page=1)
            rows = resp.get("data") if isinstance(resp, dict) else []
            print("  -> /api/public/detailed call: PASS")
            print(f"  -> Upstream Records Received: {len(rows)}")
            detailed_passed = True
            is_403_resolved = True
    except FaceChkForbidden as exc:
        print(f"  -> /api/public/detailed call: 403 FORBIDDEN ({exc})")
        print("  -> 403 Resolved: NO (Role is not ADMIN)")
    except FaceChkError as exc:
        print(f"  -> /api/public/detailed call: ERROR ({exc})")
    except Exception as exc:
        print(f"  -> Unexpected error: {exc}")

    # ----------------------------------------------------
    # TEST 4: Diagnostic Handshake / Status Endpoint
    # ----------------------------------------------------
    print("\n[TEST 4] Testing Diagnostic Health Probe...")
    async with FaceChkClient() as client:
        probe_res = await client.probe()
        print(f"  -> Probe Status: {probe_res}")

    print("\n" + "=" * 60)
    print("FINAL SUMMARY SUMMARY")
    print("=" * 60)
    print(f"FaceChk login:            {'PASS' if login_passed else 'FAIL (Credentials empty in .env)'}")
    print(f"Fresh token obtained:     {'YES' if token_obtained else 'NO'}")
    print(f"Fresh token role:         {token_role}")
    print(f"/public/detailed:         {'PASS' if detailed_passed else 'FAIL'}")
    print(f"403 resolved:             {'YES' if is_403_resolved else 'NO'}")

if __name__ == "__main__":
    asyncio.run(run_tests())
