"""
Apply the device_code unique constraint fix directly to the running database.

This script is idempotent — safe to run multiple times.
Run from backend/: python fix_device_code_constraint.py
"""
import asyncio
import sys
sys.path.insert(0, ".")
from app.database import AsyncSessionLocal
from sqlalchemy import text


async def run() -> None:
    async with AsyncSessionLocal() as db:

        # ── Step 1: Inspect current state ────────────────────────────────────
        print("\n[1/5] Inspecting current assets table state...")

        r = await db.execute(text(
            "SELECT COUNT(*) FROM assets WHERE device_code IS NOT NULL"
        ))
        non_null = r.scalar()

        r = await db.execute(text(
            "SELECT COUNT(*) FROM assets WHERE device_code IS NULL"
        ))
        null_count = r.scalar()

        print(f"      Total rows with device_code:    {non_null}")
        print(f"      Total rows without device_code: {null_count}")

        # ── Step 2: Find and remove duplicates ───────────────────────────────
        print("\n[2/5] Checking for duplicate device_code values...")
        r = await db.execute(text("""
            SELECT device_code, COUNT(*) AS cnt
            FROM assets
            WHERE device_code IS NOT NULL
            GROUP BY device_code
            HAVING COUNT(*) > 1
        """))
        dupes = r.fetchall()

        if dupes:
            print(f"      Found {len(dupes)} duplicate device_code(s) — removing extras...")
            for row in dupes:
                print(f"        device_code={row[0]!r}  count={row[1]}")

            r2 = await db.execute(text("""
                DELETE FROM assets
                WHERE id IN (
                    SELECT id FROM (
                        SELECT id,
                               ROW_NUMBER() OVER (
                                   PARTITION BY device_code
                                   ORDER BY created_at ASC NULLS LAST
                               ) AS rn
                        FROM assets
                        WHERE device_code IS NOT NULL
                    ) ranked
                    WHERE rn > 1
                )
            """))
            await db.commit()
            print(f"      Removed {r2.rowcount} duplicate row(s).")
        else:
            print("      No duplicates found.")

        # ── Step 3: Drop the broken partial index ────────────────────────────
        print("\n[3/5] Dropping partial unique index idx_assets_device_code...")
        try:
            await db.execute(text("DROP INDEX IF EXISTS idx_assets_device_code"))
            await db.commit()
            print("      Dropped (or was already absent).")
        except Exception as e:
            await db.rollback()
            print(f"      WARNING: {e}")

        # ── Step 4: Drop old constraint if it somehow exists ─────────────────
        print("\n[4/5] Ensuring no stale uq_assets_device_code constraint...")
        try:
            await db.execute(text(
                "ALTER TABLE assets DROP CONSTRAINT IF EXISTS uq_assets_device_code"
            ))
            await db.commit()
            print("      Cleaned up any stale constraint.")
        except Exception as e:
            await db.rollback()
            print(f"      WARNING: {e}")

        # ── Step 5: Add the proper UNIQUE constraint ──────────────────────────
        print("\n[5/5] Adding UNIQUE constraint uq_assets_device_code...")
        try:
            await db.execute(text(
                "ALTER TABLE assets "
                "ADD CONSTRAINT uq_assets_device_code UNIQUE (device_code)"
            ))
            await db.commit()
            print("      Constraint added successfully.")
        except Exception as e:
            await db.rollback()
            print(f"      ERROR: {e}")
            return

        # ── Verification ─────────────────────────────────────────────────────
        print("\n=== VERIFICATION ===")

        r = await db.execute(text("""
            SELECT constraint_name, constraint_type
            FROM information_schema.table_constraints
            WHERE table_name = 'assets'
              AND constraint_name = 'uq_assets_device_code'
        """))
        row = r.fetchone()
        if row:
            print(f"  CONSTRAINT: {row[0]}  type={row[1]}  [OK]")
        else:
            print("  ERROR: constraint not found after creation!")

        r = await db.execute(text("""
            SELECT indexname, indexdef
            FROM pg_indexes
            WHERE tablename = 'assets'
            ORDER BY indexname
        """))
        print("\n  Current indexes on assets:")
        for row in r.fetchall():
            print(f"    {row[0]}")
            print(f"      {row[1]}")

        print("\n  ON CONFLICT (device_code) test...")
        try:
            await db.execute(text("""
                INSERT INTO assets (id, name, type, status, device_code)
                VALUES (gen_random_uuid(), '_test_', 'RADAR', 'ACTIVE', '_test_dc_')
                ON CONFLICT (device_code) DO NOTHING
            """))
            await db.execute(text(
                "DELETE FROM assets WHERE device_code = '_test_dc_'"
            ))
            await db.commit()
            print("  ON CONFLICT (device_code) works correctly. [OK]")
        except Exception as e:
            await db.rollback()
            print(f"  ON CONFLICT test FAILED: {e}")

        print("\nDone. The device_code unique constraint is now correctly configured.\n")


asyncio.run(run())
