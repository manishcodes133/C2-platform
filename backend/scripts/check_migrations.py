#!/usr/bin/env python3
"""
check_migrations.py
===================
Pre-push validation script for Alembic migrations.
Run before pushing to ensure migration chain is healthy.

Usage:
    cd backend
    python scripts/check_migrations.py
"""

import sys
import subprocess
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
ALEMBIC_EXE = BACKEND_DIR / "venv" / "Scripts" / "alembic.exe"
if not ALEMBIC_EXE.exists():
    ALEMBIC_EXE = BACKEND_DIR / "venv" / "bin" / "alembic"


def run(cmd: list[str]) -> tuple[int, str]:
    result = subprocess.run(
        cmd, capture_output=True, text=True, cwd=str(BACKEND_DIR)
    )
    return result.returncode, (result.stdout + result.stderr).strip()


def main():
    print("=" * 50)
    print("  Alembic Migration Health Check")
    print("=" * 50)
    errors = []

    # 1. Check heads
    print("\n[1/4] Checking heads...")
    code, output = run([str(ALEMBIC_EXE), "heads"])
    heads = [l for l in output.split("\n") if l.strip() and "head" in l.lower()]
    if len(heads) > 1:
        errors.append(f"MULTIPLE HEADS DETECTED ({len(heads)}). Run: alembic merge heads -m 'merge'")
        for h in heads:
            print(f"  ⚠️  {h}")
    elif len(heads) == 1:
        print(f"  ✅ Single head: {heads[0].strip()}")
    else:
        errors.append("No heads found — migration directory may be empty")

    # 2. Check history resolves
    print("\n[2/4] Checking history integrity...")
    code, output = run([str(ALEMBIC_EXE), "history"])
    if code != 0 or "KeyError" in output or "Can't locate" in output:
        errors.append(f"History broken: {output[:200]}")
        print(f"  ❌ {output[:200]}")
    else:
        lines = [l for l in output.split("\n") if l.strip() and "->" in l]
        print(f"  ✅ {len(lines)} migration(s) in chain")

    # 3. Check current matches head
    print("\n[3/4] Checking DB is at head...")
    code, output = run([str(ALEMBIC_EXE), "current"])
    if "head" in output.lower():
        print(f"  ✅ DB is at head")
    elif code != 0 or "Can't locate" in output:
        errors.append("DB alembic_version references a missing revision")
        print(f"  ❌ {output[:200]}")
    else:
        print(f"  ⚠️  DB may not be at head: {output[:100]}")

    # 4. Check no orphan .pyc files
    print("\n[4/4] Checking for stale .pyc files...")
    pycache = BACKEND_DIR / "alembic" / "versions" / "__pycache__"
    if pycache.exists():
        pyc_files = list(pycache.glob("*.pyc"))
        py_files = {f.stem.split(".")[0] for f in (BACKEND_DIR / "alembic" / "versions").glob("*.py")}
        orphans = [f for f in pyc_files if f.stem.split(".")[0] not in py_files]
        if orphans:
            errors.append(f"{len(orphans)} orphan .pyc file(s) — run: rm -rf alembic/versions/__pycache__")
            for o in orphans[:5]:
                print(f"  ⚠️  Orphan: {o.name}")
        else:
            print(f"  ✅ No orphan .pyc files")
    else:
        print(f"  ✅ No __pycache__ directory")

    # Summary
    print("\n" + "=" * 50)
    if errors:
        print(f"  ❌ {len(errors)} ISSUE(S) FOUND:")
        for e in errors:
            print(f"     • {e}")
        print("\n  Fix these before pushing!")
        sys.exit(1)
    else:
        print("  ✅ ALL CHECKS PASSED — safe to push")
        sys.exit(0)


if __name__ == "__main__":
    main()
