"""
Install a FaceChk public-API token into backend/.env.

FaceChk mints a NEW public-API token every time the portal's Public API page is
opened, and the previous one stops working. So whenever the panel starts
returning "User Not Authorized", generate a fresh token and run this.

Usage (from backend/, venv active):

    .\\venv\\Scripts\\python.exe set_facechk_token.py "eyJhbGciOi..."

It validates the token before writing, so a login token pasted by mistake is
rejected instead of silently failing later.
"""

from __future__ import annotations

import base64
import json
import pathlib
import re
import sys
from datetime import datetime, timezone

ENV = pathlib.Path(__file__).resolve().parent / ".env"
LOGIN_ONLY_CLAIMS = {"role_id", "permission", "enable_permanent_delete"}


def claims(token: str) -> dict:
    part = token.split(".")[1]
    part += "=" * (-len(part) % 4)
    return json.loads(base64.urlsafe_b64decode(part))


def main() -> int:
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print(__doc__)
        return 2

    token = sys.argv[1].strip().strip('"').strip("'")
    # Tolerate someone pasting the whole header line.
    token = re.sub(r"^(Authorization\s*:\s*)?bearer\s+", "", token, flags=re.I).strip()

    print("Validating token")
    print("-" * 58)

    if token.count(".") != 2 or not token.startswith("eyJ"):
        print("  REJECTED: not a JWT (must start 'eyJ' and contain two dots)")
        return 1

    try:
        c = claims(token)
    except Exception as exc:                                # noqa: BLE001
        print(f"  REJECTED: could not decode payload — {exc}")
        return 1

    print(f"  length       : {len(token)}")
    print(f"  user_name    : {c.get('user_name')}")
    print(f"  type_of_user : {c.get('type_of_user')}")

    wrong = LOGIN_ONLY_CLAIMS & set(c)
    if wrong:
        print(f"  REJECTED: this is a LOGIN token (carries {sorted(wrong)}).")
        print("            The public API only accepts the token from")
        print("            Portal > Public API > Public API Details.")
        return 1

    exp = c.get("exp")
    if exp:
        expires = datetime.fromtimestamp(exp, timezone.utc)
        days = (expires - datetime.now(timezone.utc)).days
        print(f"  expires      : {expires:%Y-%m-%d %H:%M UTC}  ({days} days left)")
        if days < 0:
            print("  REJECTED: already expired")
            return 1

    if exp and c.get("iat"):
        minted = datetime.fromtimestamp(c["iat"], timezone.utc)
        print(f"  minted       : {minted:%Y-%m-%d %H:%M:%S UTC}")

    print("  OK: this is a public-API token")

    if not ENV.exists():
        print(f"\n  ERROR: {ENV} not found")
        return 1

    raw = ENV.read_bytes().decode("utf-8")
    backup = ENV.parent / ".env.bak"
    backup.write_bytes(raw.encode("utf-8"))

    if re.search(r"^FACECHK_PUBLIC_API_TOKEN=", raw, re.M):
        new = re.sub(r"^FACECHK_PUBLIC_API_TOKEN=[^\r\n]*", "FACECHK_PUBLIC_API_TOKEN=" + token, raw,
                     count=1, flags=re.M)
    elif re.search(r"^FACECHK_TOKEN=", raw, re.M):
        new = re.sub(r"^FACECHK_TOKEN=[^\r\n]*", "FACECHK_PUBLIC_API_TOKEN=" + token, raw,
                     count=1, flags=re.M)
    else:
        nl = "\r\n" if "\r\n" in raw else "\n"
        new = raw + (nl if not raw.endswith(nl) else "") + "FACECHK_PUBLIC_API_TOKEN=" + token + nl

    ENV.write_bytes(new.encode("utf-8"))

    check = re.search(r"^FACECHK_PUBLIC_API_TOKEN=([^\r\n]*)", new, re.M).group(1)
    print()
    print("Written to backend/.env")
    print("-" * 58)
    print(f"  stored {len(check)} chars, clean={check == check.strip()}")
    print(f"  backup: {backup.name}")
    print()
    print("NEXT: restart the backend, then run one sync.")
    print("      Do NOT reopen the Public API page — it mints a new token")
    print("      and kills this one.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
