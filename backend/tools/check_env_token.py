import pathlib
import re

env_file = pathlib.Path(__file__).resolve().parent.parent / ".env"
if env_file.exists():
    text = env_file.read_text(encoding="utf-8")
    m = re.search(r"^FACECHK_PUBLIC_API_TOKEN=(.*)$", text, re.MULTILINE)
    if m:
        val = m.group(1).strip().strip('"').strip("'")
        val_clean = re.sub(r"^bearer\s+", "", val, flags=re.IGNORECASE).strip()
        print("FACECHK_PUBLIC_API_TOKEN line found: True")
        print(f"Token configured: {bool(val_clean)}")
        print(f"Token length: {len(val_clean)}")
    else:
        print("FACECHK_PUBLIC_API_TOKEN line found: False")
else:
    print(f"{env_file} does not exist")
