-- Run explicitly during a maintenance window after the existing application schema.
-- This migration does not connect to or start hardware services.
CREATE TABLE IF NOT EXISTS installation_license (
    id integer PRIMARY KEY CHECK (id = 1),
    token text NOT NULL,
    sequence integer NOT NULL,
    max_assets integer NOT NULL CHECK (max_assets >= 0),
    max_users integer NOT NULL CHECK (max_users >= 0),
    starts_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    imported_by uuid NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS installation_license_history (
    sequence integer PRIMARY KEY,
    license_id uuid NOT NULL UNIQUE,
    token_sha256 text NOT NULL,
    imported_by uuid NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS installation_license_usage (
    resource text PRIMARY KEY CHECK (resource IN ('assets', 'users')),
    used bigint NOT NULL CHECK (used >= 0)
);
LOCK TABLE assets, users IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO installation_license_usage SELECT 'assets', count(*) FROM assets
ON CONFLICT (resource) DO UPDATE SET used = EXCLUDED.used;
INSERT INTO installation_license_usage SELECT 'users', count(*) FROM users
ON CONFLICT (resource) DO UPDATE SET used = EXCLUDED.used;

CREATE OR REPLACE FUNCTION enforce_installation_quota() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE cap integer; active installation_license%ROWTYPE; current_used bigint;
BEGIN
    -- Serialize imports, inserts, deletes and bulk statements across workers.
    PERFORM pg_advisory_xact_lock(724219031);
    IF TG_OP = 'DELETE' THEN
        UPDATE installation_license_usage SET used = used - 1 WHERE resource = TG_TABLE_NAME;
        RETURN OLD;
    END IF;
    SELECT * INTO active FROM installation_license WHERE id = 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'LICENSE_MISSING: Import an installation license before creating records.' USING ERRCODE = 'P0001'; END IF;
    IF clock_timestamp() < active.starts_at OR clock_timestamp() >= active.expires_at THEN
        RAISE EXCEPTION 'LICENSE_INACTIVE: License has not started or has expired.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM installation_license_revocations r JOIN installation_license_history h ON h.license_id=r.license_id WHERE h.sequence=active.sequence) THEN
        RAISE EXCEPTION 'LICENSE_REVOKED: Installation license revoked.' USING ERRCODE='P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM installation_license_state WHERE id=1 AND last_observed_at > clock_timestamp() + interval '5 minutes') THEN
        RAISE EXCEPTION 'LICENSE_CLOCK_ROLLBACK: Server clock moved backwards.' USING ERRCODE='P0001';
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
-- AFTER INSERT avoids counting INSERT ... ON CONFLICT DO NOTHING attempts.
DROP TRIGGER IF EXISTS installation_asset_quota ON assets;
CREATE TRIGGER installation_asset_quota AFTER INSERT OR DELETE ON assets
FOR EACH ROW EXECUTE FUNCTION enforce_installation_quota();
DROP TRIGGER IF EXISTS installation_user_quota ON users;
CREATE TRIGGER installation_user_quota AFTER INSERT OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION enforce_installation_quota();


-- Release lifecycle extension. Apply explicitly; never at application startup.
CREATE TABLE IF NOT EXISTS installation_license_pending (
    id integer PRIMARY KEY CHECK(id=1), token text NOT NULL, sequence integer NOT NULL UNIQUE,
    imported_by uuid NOT NULL, staged_at timestamptz NOT NULL DEFAULT clock_timestamp(), activation_error text
);
CREATE TABLE IF NOT EXISTS installation_license_state (
    id integer PRIMARY KEY CHECK(id=1), customer_id text NOT NULL, machine_id text NOT NULL,
    last_observed_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS installation_license_revocations (
    license_id uuid PRIMARY KEY, token text NOT NULL, imported_by uuid NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE OR REPLACE FUNCTION reject_inventory_truncate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'LICENSE_STORAGE_INVALID: Inventory TRUNCATE is not allowed; use audited deletes.'; END; $$;
DROP TRIGGER IF EXISTS installation_asset_truncate ON assets;
CREATE TRIGGER installation_asset_truncate BEFORE TRUNCATE ON assets FOR EACH STATEMENT EXECUTE FUNCTION reject_inventory_truncate();
DROP TRIGGER IF EXISTS installation_user_truncate ON users;
CREATE TRIGGER installation_user_truncate BEFORE TRUNCATE ON users FOR EACH STATEMENT EXECUTE FUNCTION reject_inventory_truncate();

ALTER TABLE installation_license_history ADD COLUMN IF NOT EXISTS activated_at timestamptz DEFAULT clock_timestamp();

REVOKE ALL ON FUNCTION enforce_installation_quota() FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_inventory_truncate() FROM PUBLIC;
