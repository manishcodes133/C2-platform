"""add_licensing_triggers_and_functions

Revision ID: f2a2870a8f8a
Revises: 4a2e424ae7b7
Create Date: 2026-10-29 12:41:21.141724

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f2a2870a8f8a'
down_revision: Union[str, Sequence[str], None] = '4a2e424ae7b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema: add licensing trigger functions, triggers, and usage counters."""
    # 1. Ensure activated_at exists on installation_license_history
    op.execute("""
        ALTER TABLE installation_license_history
        ADD COLUMN IF NOT EXISTS activated_at timestamptz DEFAULT clock_timestamp();
    """)

    # 2. Reconcile / initialize resource usage counters for assets and users
    op.execute("""
        LOCK TABLE assets, users IN SHARE ROW EXCLUSIVE MODE;
        INSERT INTO installation_license_usage (resource, used)
        SELECT 'assets', count(*) FROM assets
        ON CONFLICT (resource) DO UPDATE SET used = EXCLUDED.used;

        INSERT INTO installation_license_usage (resource, used)
        SELECT 'users', count(*) FROM users
        ON CONFLICT (resource) DO UPDATE SET used = EXCLUDED.used;
    """)

    # 3. Create or replace trigger function: enforce_installation_quota
    op.execute("""
        CREATE OR REPLACE FUNCTION enforce_installation_quota()
        RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
        DECLARE
            cap integer;
            active installation_license%ROWTYPE;
            current_used bigint;
        BEGIN
            -- Serialize imports, inserts, deletes and bulk statements across workers.
            PERFORM pg_advisory_xact_lock(724219031);
            IF TG_OP = 'DELETE' THEN
                UPDATE installation_license_usage SET used = used - 1 WHERE resource = TG_TABLE_NAME;
                RETURN OLD;
            END IF;
            SELECT * INTO active FROM installation_license WHERE id = 1;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'LICENSE_MISSING: Import an installation license before creating records.' USING ERRCODE = 'P0001';
            END IF;
            IF clock_timestamp() < active.starts_at OR clock_timestamp() >= active.expires_at THEN
                RAISE EXCEPTION 'LICENSE_INACTIVE: License has not started or has expired.' USING ERRCODE = 'P0001';
            END IF;
            IF EXISTS (
                SELECT 1 FROM installation_license_revocations r
                JOIN installation_license_history h ON h.license_id = r.license_id
                WHERE h.sequence = active.sequence
            ) THEN
                RAISE EXCEPTION 'LICENSE_REVOKED: Installation license revoked.' USING ERRCODE = 'P0001';
            END IF;
            IF EXISTS (
                SELECT 1 FROM installation_license_state
                WHERE id = 1 AND last_observed_at > clock_timestamp() + interval '5 minutes'
            ) THEN
                RAISE EXCEPTION 'LICENSE_CLOCK_ROLLBACK: Server clock moved backwards.' USING ERRCODE = 'P0001';
            END IF;
            cap := CASE WHEN TG_TABLE_NAME = 'assets' THEN active.max_assets ELSE active.max_users END;
            UPDATE installation_license_usage SET used = used + 1
                WHERE resource = TG_TABLE_NAME AND used < cap RETURNING used INTO current_used;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'LICENSE_LIMIT_REACHED: % limit (%) reached. Contact your license provider.', TG_TABLE_NAME, cap USING ERRCODE = 'P0001';
            END IF;
            RETURN NEW;
        END;
        $$;
    """)

    # 4. Create or replace trigger function: reject_inventory_truncate
    op.execute("""
        CREATE OR REPLACE FUNCTION reject_inventory_truncate()
        RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
        BEGIN
            RAISE EXCEPTION 'LICENSE_STORAGE_INVALID: Inventory TRUNCATE is not allowed; use audited deletes.';
        END;
        $$;
    """)

    # 5. Revoke public execution privileges from trigger functions
    op.execute("""
        REVOKE ALL ON FUNCTION enforce_installation_quota() FROM PUBLIC;
        REVOKE ALL ON FUNCTION reject_inventory_truncate() FROM PUBLIC;
    """)

    # 6. Create triggers on assets and users
    op.execute("""
        DROP TRIGGER IF EXISTS installation_asset_quota ON assets;
        CREATE TRIGGER installation_asset_quota
        AFTER INSERT OR DELETE ON assets
        FOR EACH ROW EXECUTE FUNCTION enforce_installation_quota();

        DROP TRIGGER IF EXISTS installation_user_quota ON users;
        CREATE TRIGGER installation_user_quota
        AFTER INSERT OR DELETE ON users
        FOR EACH ROW EXECUTE FUNCTION enforce_installation_quota();

        DROP TRIGGER IF EXISTS installation_asset_truncate ON assets;
        CREATE TRIGGER installation_asset_truncate
        BEFORE TRUNCATE ON assets
        FOR EACH STATEMENT EXECUTE FUNCTION reject_inventory_truncate();

        DROP TRIGGER IF EXISTS installation_user_truncate ON users;
        CREATE TRIGGER installation_user_truncate
        BEFORE TRUNCATE ON users
        FOR EACH STATEMENT EXECUTE FUNCTION reject_inventory_truncate();
    """)


def downgrade() -> None:
    """Downgrade schema: remove licensing triggers and functions."""
    op.execute("""
        DROP TRIGGER IF EXISTS installation_asset_quota ON assets;
        DROP TRIGGER IF EXISTS installation_user_quota ON users;
        DROP TRIGGER IF EXISTS installation_asset_truncate ON assets;
        DROP TRIGGER IF EXISTS installation_user_truncate ON users;

        DROP FUNCTION IF EXISTS enforce_installation_quota();
        DROP FUNCTION IF EXISTS reject_inventory_truncate();
    """)
