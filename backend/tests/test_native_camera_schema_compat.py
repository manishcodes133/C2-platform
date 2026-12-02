"""Native-camera schema compatibility and Alembic detection tests.

1. Every existing-provider regression test runs again on a database WITHOUT the
   native-camera migration (columns and partial index removed). This proves the
   deferred columns keep i2V / Milestone SELECT, INSERT, UPDATE, refresh and
   serialization working before a teammate migrates.
2. Explicit ORM checks of the same operations on the unmigrated schema.
3. Alembic ``compare_metadata`` detects exactly the native-camera changes on
   ``vms_cameras`` and nothing else on ``vms_cameras`` / ``assets``.

Run in its own process:
    python -m unittest tests.test_native_camera_schema_compat -v
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_camera_support import (  # noqa: E402  (must precede app imports)
    NATIVE_COLUMNS, NATIVE_INDEX, RAW_URL, SKIP_REASON, async_engine,
    rebuild_schema, sync_engine, vms_camera_columns,
)
import test_vms_regression_existing_providers as existing  # noqa: E402


class UnmigratedExistingProviderRegressionTests(existing.ExistingProviderRegressionTests):
    """All existing i2V/Milestone behaviour on a database without the migration."""

    MIGRATED = False

    async def test_harness_really_removed_native_schema(self):
        columns = vms_camera_columns(self.sync)
        for column in NATIVE_COLUMNS:
            self.assertNotIn(column, columns)
        self.assertIn("provider_camera_id", columns)


def _env_include_object(object_, name, type_, reflected, compare_to):
    """Same filter as alembic/env.py (kept in sync deliberately)."""
    protected = {"spatial_ref_sys", "topology", "layer", "geography_columns", "geometry_columns"}
    if type_ == "table" and name in protected:
        return False
    if type_ == "table" and reflected and compare_to is None:
        return False
    return True


def _camera_and_asset_diffs(engine):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from app.database import Base
    import app.models  # noqa: F401
    import app.modules.vms.models  # noqa: F401

    with engine.connect() as conn:
        ctx = MigrationContext.configure(
            conn, opts={"compare_type": True, "include_object": _env_include_object}
        )
        diffs = compare_metadata(ctx, Base.metadata)
    flat = []
    for diff in diffs:
        flat.extend(diff if isinstance(diff, list) else [diff])

    def table_of(diff):
        for part in diff[1:]:
            if isinstance(part, str):
                return part
            table = getattr(part, "table", None)
            if table is not None:
                return table.name
            if hasattr(part, "columns") and hasattr(part, "schema"):
                return part.name
        return None

    return [d for d in flat if table_of(d) in ("vms_cameras", "assets")]


@unittest.skipUnless(RAW_URL, SKIP_REASON)
class UnmigratedOrmOperationTests(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        from sqlalchemy.ext.asyncio import async_sessionmaker
        from app.database import AsyncSessionLocal

        self.sync = sync_engine()
        rebuild_schema(self.sync, migrated=False)
        self.engine = async_engine()
        kw = {k: v for k, v in AsyncSessionLocal.kw.items() if k != "bind"}
        self.Session = async_sessionmaker(self.engine, **kw)

    async def asyncTearDown(self):
        await self.engine.dispose()
        self.sync.dispose()

    async def test_select_insert_update_refresh_serialize(self):
        from sqlalchemy import select
        from app.models import Asset, VMSCamera
        from app.modules.vms.schemas import CameraResponse

        async with self.Session() as db:
            asset = Asset(name="MS Gate", type="CAMERA", status="ACTIVE")
            db.add(asset)
            await db.flush()
            cam = VMSCamera(asset_id=asset.id, provider="milestone", provider_camera_id="ms-1",
                            name="MS Gate", is_selected=True, extra_data={"a": 1})
            db.add(cam)
            await db.commit()                       # INSERT
            await db.refresh(cam)                   # refresh
            cam.name = "MS Gate (renamed)"
            cam.status = "online"
            await db.commit()                       # UPDATE
            await db.refresh(cam)
            dumped = CameraResponse.model_validate(cam).model_dump()   # serialization
            self.assertEqual(dumped["name"], "MS Gate (renamed)")
            for column in NATIVE_COLUMNS:
                self.assertNotIn(column, dumped)

        async with self.Session() as db:                               # SELECT
            rows = (await db.execute(select(VMSCamera))).scalars().all()
            self.assertEqual([r.provider_camera_id for r in rows], ["ms-1"])

    def test_native_columns_are_table_columns_but_not_orm_attributes(self):
        from sqlalchemy import inspect, select
        from sqlalchemy.dialects import postgresql
        from app.models import VMSCamera

        mapper = inspect(VMSCamera)
        for column in NATIVE_COLUMNS:
            self.assertIn(column, VMSCamera.__table__.c)      # visible to create_all / Alembic
            self.assertNotIn(column, mapper.attrs)             # invisible to ORM persistence
        sql = str(select(VMSCamera).compile(dialect=postgresql.dialect()))
        for column in NATIVE_COLUMNS:
            self.assertNotIn(column, sql)

    async def test_explicit_native_column_read_fails_on_unmigrated_db(self):
        """Documents the boundary: native code must check the schema first."""
        from sqlalchemy import select
        from sqlalchemy.exc import ProgrammingError
        from app.models import VMSCamera

        async with self.Session() as db:
            with self.assertRaises(ProgrammingError):
                await db.execute(select(VMSCamera.__table__.c.source_username))

    def test_autogenerate_detects_exactly_the_native_changes(self):
        diffs = _camera_and_asset_diffs(self.sync)
        kinds = sorted((d[0], getattr(d[3], "name", None) if d[0] == "add_column" else d[1].name)
                       for d in diffs)
        self.assertEqual(kinds, [
            ("add_column", "source_password_encrypted"),
            ("add_column", "source_username"),
            ("add_index", NATIVE_INDEX),
        ])
        for diff in diffs:
            if diff[0] == "add_column":
                self.assertEqual(diff[2], "vms_cameras")
                self.assertTrue(diff[3].nullable)
                self.assertIsNone(diff[3].server_default)
                self.assertFalse(diff[3].foreign_keys)
            else:
                index = diff[1]
                self.assertTrue(index.unique)
                self.assertEqual([c.name for c in index.columns], ["provider_camera_id"])
                where = str(index.dialect_options["postgresql"]["where"])
                self.assertIn("native_onvif", where)
                self.assertIn("native_rtsp", where)


@unittest.skipUnless(RAW_URL, SKIP_REASON)
class MigratedSchemaDriftTests(unittest.TestCase):

    def test_no_drift_on_cameras_or_assets_after_migration(self):
        engine = sync_engine()
        try:
            rebuild_schema(engine, migrated=True)
            self.assertEqual(_camera_and_asset_diffs(engine), [])
        finally:
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
