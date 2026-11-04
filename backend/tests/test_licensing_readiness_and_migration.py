"""Integration and unit tests for licensing schema readiness and Alembic migration.

Tests cover:
1. All required licensing triggers present and enabled.
2. A required trigger missing.
3. A required trigger disabled.
4. An expected trigger function missing.
5. Startup with a correctly configured database.
6. Startup failure when licensing protections are genuinely missing.
7. Migration on a fresh PostgreSQL database.
8. Migration against an existing database.
9. Migration downgrade behavior where applicable.
"""

import asyncio
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from alembic.config import Config
from alembic import command

from app.config import settings
from app.licensing.readiness import check_schema, REQUIRED_TRIGGERS, REQUIRED_FUNCTIONS

REPO_ROOT = Path(__file__).resolve().parents[2]
INIT_SQL_PATH = REPO_ROOT / "database" / "init.sql"
INIT_SQL = INIT_SQL_PATH.read_text(encoding="utf-8")


def get_test_urls():
    sync_url = settings.SYNC_DATABASE_URL or settings.DATABASE_URL.replace('+asyncpg', '+psycopg2')
    u = make_url(sync_url)
    host = '127.0.0.1' if u.host in ('localhost', '127.0.0.1') else u.host
    base_test_sync = f"postgresql+psycopg2://{u.username}:{u.password}@{host}:{u.port}/license_test"
    base_test_async = f"postgresql+asyncpg://{u.username}:{u.password}@{host}:{u.port}/license_test"
    return base_test_sync, base_test_async


class LicensingReadinessAndMigrationTests(unittest.IsolatedAsyncioTestCase):

    @classmethod
    def setUpClass(cls):
        cls.test_sync_url, cls.test_async_url = get_test_urls()
        cls._orig_sync = os.environ.get("SYNC_DATABASE_URL")
        cls._orig_async = os.environ.get("DATABASE_URL")
        os.environ["SYNC_DATABASE_URL"] = cls.test_sync_url
        os.environ["DATABASE_URL"] = cls.test_async_url

        cls.sync_engine = create_engine(cls.test_sync_url)
        cls.alembic_cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        cls.alembic_cfg.set_main_option("sqlalchemy.url", cls.test_sync_url)
        cls.alembic_cfg.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))

    @classmethod
    def tearDownClass(cls):
        cls.sync_engine.dispose()
        if cls._orig_sync is not None:
            os.environ["SYNC_DATABASE_URL"] = cls._orig_sync
        else:
            os.environ.pop("SYNC_DATABASE_URL", None)
        if cls._orig_async is not None:
            os.environ["DATABASE_URL"] = cls._orig_async
        else:
            os.environ.pop("DATABASE_URL", None)

    async def asyncSetUp(self):
        self.async_engine = create_async_engine(self.test_async_url)
        self.sessions = async_sessionmaker(self.async_engine, expire_on_commit=False)

    async def asyncTearDown(self):
        await self.async_engine.dispose()

    def _reset_and_migrate_to_head(self):
        """Prepare fresh schema at migration head in test database."""
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO PUBLIC;")
            conn.exec_driver_sql(INIT_SQL)
        command.upgrade(self.alembic_cfg, "head")

    # 1. All required licensing triggers present and enabled
    async def test_01_all_triggers_present_and_enabled(self):
        self._reset_and_migrate_to_head()
        async with self.sessions() as db:
            await check_schema(db)

    # 2. A required trigger missing
    async def test_02_required_trigger_missing(self):
        self._reset_and_migrate_to_head()
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP TRIGGER IF EXISTS installation_asset_quota ON assets;")
        async with self.sessions() as db:
            with self.assertRaises(RuntimeError) as ctx:
                await check_schema(db)
            self.assertIn("Licensing triggers missing or disabled", str(ctx.exception))
            self.assertIn("Trigger 'installation_asset_quota' is missing on table 'assets'", str(ctx.exception))

    # 3. A required trigger disabled
    async def test_03_required_trigger_disabled(self):
        self._reset_and_migrate_to_head()
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("ALTER TABLE users DISABLE TRIGGER installation_user_quota;")
        async with self.sessions() as db:
            with self.assertRaises(RuntimeError) as ctx:
                await check_schema(db)
            self.assertIn("Licensing triggers missing or disabled", str(ctx.exception))
            self.assertIn("Trigger 'installation_user_quota' on table 'users' is disabled", str(ctx.exception))

    # 4. An expected trigger function missing
    async def test_04_expected_function_missing(self):
        self._reset_and_migrate_to_head()
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP TRIGGER IF EXISTS installation_asset_quota ON assets;")
            conn.exec_driver_sql("DROP TRIGGER IF EXISTS installation_user_quota ON users;")
            conn.exec_driver_sql("DROP FUNCTION IF EXISTS enforce_installation_quota CASCADE;")
        async with self.sessions() as db:
            with self.assertRaises(RuntimeError) as ctx:
                await check_schema(db)
            self.assertIn("missing trigger functions", str(ctx.exception))
            self.assertIn("enforce_installation_quota", str(ctx.exception))

    # 5. Startup with a correctly configured database (against main database)
    async def test_05_startup_with_correctly_configured_main_db(self):
        from app.database import AsyncSessionLocal
        async with AsyncSessionLocal() as session:
            await check_schema(session)

    # 6. Startup failure when licensing protections are genuinely missing
    async def test_06_startup_failure_when_protections_missing(self):
        self._reset_and_migrate_to_head()
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP TRIGGER IF EXISTS installation_asset_truncate ON assets;")
        async with self.sessions() as db:
            with self.assertRaises(RuntimeError) as ctx:
                await check_schema(db)
            self.assertIn("Trigger 'installation_asset_truncate' is missing on table 'assets'", str(ctx.exception))

    # 7. Migration on a fresh PostgreSQL database
    def test_07_migration_fresh_database(self):
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO PUBLIC;")
            conn.exec_driver_sql(INIT_SQL)
        # Run upgrade head from empty schema
        command.upgrade(self.alembic_cfg, "head")
        with self.sync_engine.connect() as conn:
            ver = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
            self.assertIn(ver, ["f2a2870a8f8a", "48237ee17754"])
            triggers = conn.execute(text("""
                SELECT tgname FROM pg_trigger
                WHERE tgname IN ('installation_asset_quota', 'installation_user_quota', 'installation_asset_truncate', 'installation_user_truncate')
            """)).scalars().all()
            self.assertEqual(set(triggers), set(REQUIRED_TRIGGERS.keys()))

    # 8. Migration against an existing database
    def test_08_migration_existing_database(self):
        # 1. Upgrade to previous revision 4a2e424ae7b7
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO PUBLIC;")
            conn.exec_driver_sql(INIT_SQL)
        command.upgrade(self.alembic_cfg, "4a2e424ae7b7")
        # 2. Add some existing assets and users data
        with self.sync_engine.begin() as conn:
            conn.exec_driver_sql("""
                INSERT INTO assets (id, name) VALUES (gen_random_uuid(), 'Test Asset 1');
                INSERT INTO users (id, username, email, hashed_password) VALUES (gen_random_uuid(), 'user1', 'user1@test.com', 'hash');
                INSERT INTO users (id, username, email, hashed_password) VALUES (gen_random_uuid(), 'user2', 'user2@test.com', 'hash');
            """)
        # 3. Upgrade to head (f2a2870a8f8a)
        command.upgrade(self.alembic_cfg, "head")
        # 4. Verify triggers created and counters reconciled
        with self.sync_engine.connect() as conn:
            usage = dict(conn.execute(text("SELECT resource, used FROM installation_license_usage")).all())
            self.assertEqual(usage.get("assets"), 1)
            self.assertEqual(usage.get("users"), 2)

    # 9. Migration downgrade behavior
    def test_09_migration_downgrade(self):
        self._reset_and_migrate_to_head()
        command.downgrade(self.alembic_cfg, "4a2e424ae7b7")
        with self.sync_engine.connect() as conn:
            ver = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
            self.assertEqual(ver, "4a2e424ae7b7")
            triggers = conn.execute(text("""
                SELECT tgname FROM pg_trigger
                WHERE tgname IN ('installation_asset_quota', 'installation_user_quota', 'installation_asset_truncate', 'installation_user_truncate')
            """)).scalars().all()
            self.assertEqual(len(triggers), 0)
            funcs = conn.execute(text("""
                SELECT proname FROM pg_proc WHERE proname IN ('enforce_installation_quota', 'reject_inventory_truncate')
            """)).scalars().all()
            self.assertEqual(len(funcs), 0)
        # Restore to head for cleanup
        command.upgrade(self.alembic_cfg, "head")


if __name__ == "__main__":
    unittest.main()
