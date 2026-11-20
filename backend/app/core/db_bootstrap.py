import json
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.config import settings
from app.core.security import hash_password
from app.database import Base

# Important:
# Register Access Control models on Base.metadata before Base.metadata.create_all()
# is executed. Without importing the model package, SQLAlchemy may not know that
# these Access Control tables exist.
import app.modules.access_control.models  # noqa: F401
import app.models  # ensure all models are registered on Base.metadata


SCHEMA_PATCH_STATEMENTS = [
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id)",
    "ALTER TABLE roles ADD COLUMN IF NOT EXISTS level INTEGER DEFAULT 1",
    "UPDATE roles SET level = 10 WHERE name = 'ADMIN' AND (level IS NULL OR level = 1)",
    "UPDATE roles SET level = 5 WHERE name = 'OPERATOR' AND (level IS NULL OR level = 1)",

    "ALTER TABLE rf_signals ADD COLUMN IF NOT EXISTS modulation VARCHAR(50) DEFAULT 'UNKNOWN'",
    "ALTER TABLE rf_signals ADD COLUMN IF NOT EXISTS bandwidth_hz DOUBLE PRECISION",
    "ALTER TABLE rf_signals ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION DEFAULT 0.5",
    "ALTER TABLE rf_signals ADD COLUMN IF NOT EXISTS doa_deg DOUBLE PRECISION",

    # -------------------------------------------------------------------------
    # Assets schema patches
    # -------------------------------------------------------------------------
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS height_m DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS range_m DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS bearing_deg DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS fov_deg DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS device_code VARCHAR(100)",

    # Columns required by the current Asset SQLAlchemy model.
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS signal_source VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS frequency DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS port INTEGER",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS operator_id INTEGER",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS ip_address VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS icon VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS color VARCHAR(7)",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS tcp_port INTEGER",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS circle_range_km DOUBLE PRECISION",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS connection_status VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS health_status VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_connection_type VARCHAR(10)",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_el_port VARCHAR",
    "ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_range_factor DOUBLE PRECISION",

    # PostgreSQL does NOT support:
    #
    # ALTER TABLE assets
    # ADD CONSTRAINT IF NOT EXISTS ...
    #
    # Therefore check pg_constraint explicitly.
    """
    DO $$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = 'uq_assets_device_code'
              AND conrelid = 'assets'::regclass
        ) THEN
            ALTER TABLE assets
            ADD CONSTRAINT uq_assets_device_code
            UNIQUE (device_code);
        END IF;
    END $$;
    """,

    # -------------------------------------------------------------------------
    # Direction Finder
    # -------------------------------------------------------------------------
    "ALTER TABLE direction_finder_profiles ADD COLUMN IF NOT EXISTS port INTEGER",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN manufacturer DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN model_number DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN serial_number DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN platform_class DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN mobility_class DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN mission_domain DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN antenna_array_type DROP NOT NULL",
    "ALTER TABLE direction_finder_profiles ALTER COLUMN security_classification DROP NOT NULL",

    # -------------------------------------------------------------------------
    # Jammer
    # -------------------------------------------------------------------------
    "ALTER TABLE jammer_profiles ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64)",
    "ALTER TABLE jammer_profiles ADD COLUMN IF NOT EXISTS port INTEGER",
    "UPDATE jammer_profiles SET ip_address = '127.0.0.1' WHERE ip_address IS NULL OR trim(ip_address) = ''",
    "UPDATE jammer_profiles SET port = 5001 WHERE port IS NULL",
    "ALTER TABLE jammer_profiles ALTER COLUMN ip_address SET NOT NULL",
    "ALTER TABLE jammer_profiles ALTER COLUMN port SET NOT NULL",

    # -------------------------------------------------------------------------
    # Normalize Asset type values
    # -------------------------------------------------------------------------
    """
    UPDATE assets
    SET type = CASE
        WHEN replace(
            upper(regexp_replace(trim(type), '[\\s-]+', '_', 'g')),
            '_',
            ''
        ) IN ('DF', 'DIRECTIONFINDER')
            THEN 'DIRECTION_FINDER'

        WHEN replace(
            upper(regexp_replace(trim(type), '[\\s-]+', '_', 'g')),
            '_',
            ''
        ) IN ('C2', 'C2NODE')
            THEN 'C2_NODE'

        WHEN replace(
            upper(regexp_replace(trim(type), '[\\s-]+', '_', 'g')),
            '_',
            ''
        ) = 'JAMMER'
            THEN 'JAMMER'

        ELSE upper(regexp_replace(trim(type), '[\\s-]+', '_', 'g'))
    END
    WHERE type IS NOT NULL
      AND trim(type) <> ''
    """,

    # -------------------------------------------------------------------------
    # Alerts / Audit / Geospatial
    # -------------------------------------------------------------------------
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS alert_name VARCHAR(255)",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS alert_type VARCHAR(100)",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ",
    "ALTER TABLE alerts ALTER COLUMN last_seen SET DEFAULT now()",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS occurrence_count INTEGER",
    "ALTER TABLE alerts ADD COLUMN IF NOT EXISTS other JSONB",

    "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS details JSONB DEFAULT '{}'::jsonb",
    "UPDATE audit_logs SET details = '{}'::jsonb WHERE details IS NULL",

    "ALTER TABLE geospatial_ingestion_sources ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
    "UPDATE geospatial_ingestion_sources SET is_active = TRUE WHERE is_active IS NULL",

    # -------------------------------------------------------------------------
    # User role repair
    # -------------------------------------------------------------------------
    """
    UPDATE users
    SET role_id = COALESCE(
        (SELECT id FROM roles WHERE name = 'OPERATOR' LIMIT 1),
        (SELECT id FROM roles WHERE name = 'ADMIN' LIMIT 1)
    )
    WHERE role_id IS NULL
    """,

    "ALTER TABLE users ALTER COLUMN role_id SET NOT NULL",

    # -------------------------------------------------------------------------
    # Permissions
    # -------------------------------------------------------------------------
    "INSERT INTO permissions (resource, action, scope) VALUES ('assets','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('assets','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('rf','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('rf','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('sms','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('sms','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('sms_threat','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('sms_threat','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    UPDATE pids_zone_upload_meta
    SET asset_id = (
        SELECT id
        FROM assets
        WHERE type = 'PIDS_NODE'
          AND name ILIKE '%fiber%'
        LIMIT 1
    )
    WHERE asset_id IS NULL
      AND EXISTS (
        SELECT 1
        FROM assets
        WHERE type = 'PIDS_NODE'
          AND name ILIKE '%fiber%'
    )
    """,

    "INSERT INTO permissions (resource, action, scope) VALUES ('tcp_listener','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('tcp_listener','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('telecom','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('telecom','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('users','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('users','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('roles','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('roles','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    "INSERT INTO permissions (resource, action, scope) VALUES ('permissions','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('permissions','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'ADMIN'
     AND (p.resource, p.action) IN (
        ('assets','read'),
        ('assets','write'),
        ('rf','read'),
        ('rf','write'),
        ('sms','read'),
        ('sms','write'),
        ('sms_threat','read'),
        ('sms_threat','write'),
        ('tcp_listener','read'),
        ('tcp_listener','write'),
        ('telecom','read'),
        ('telecom','write'),
        ('users','read'),
        ('users','write'),
        ('roles','read'),
        ('roles','write'),
        ('permissions','read'),
        ('permissions','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'OPERATOR'
     AND (p.resource, p.action) IN (
        ('assets','read'),
        ('rf','read'),
        ('sms','read'),
        ('sms','write'),
        ('sms_threat','read'),
        ('sms_threat','write'),
        ('tcp_listener','read'),
        ('tcp_listener','write'),
        ('telecom','read')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    # -------------------------------------------------------------------------
    # Tracking permissions
    # -------------------------------------------------------------------------
    "INSERT INTO permissions (resource, action, scope) VALUES ('tracking','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('tracking','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'ADMIN'
     AND (p.resource, p.action) IN (
        ('tracking','read'),
        ('tracking','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'OPERATOR'
     AND (p.resource, p.action) IN (
        ('tracking','read'),
        ('tracking','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    # -------------------------------------------------------------------------
    # Spectrum permissions
    # -------------------------------------------------------------------------
    "INSERT INTO permissions (resource, action, scope) VALUES ('spectrum','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('spectrum','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'ADMIN'
     AND (p.resource, p.action) IN (
        ('spectrum','read'),
        ('spectrum','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'OPERATOR'
     AND (p.resource, p.action) IN (
        ('spectrum','read'),
        ('spectrum','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    # -------------------------------------------------------------------------
    # VMS
    # -------------------------------------------------------------------------
    "ALTER TABLE vms_incidents ADD COLUMN IF NOT EXISTS occurrence_count INTEGER",
    "UPDATE vms_incidents SET occurrence_count = 1 WHERE occurrence_count IS NULL",
    "ALTER TABLE vms_incidents ALTER COLUMN occurrence_count SET DEFAULT 1",
    "ALTER TABLE vms_incidents ALTER COLUMN occurrence_count SET NOT NULL",

    "ALTER TABLE vms_cameras ADD COLUMN IF NOT EXISTS is_selected BOOLEAN NOT NULL DEFAULT FALSE",

    # -------------------------------------------------------------------------
    # Receivers
    # -------------------------------------------------------------------------
    "ALTER TABLE receivers ADD COLUMN IF NOT EXISTS device_id INTEGER",

    # -------------------------------------------------------------------------
    # Electric Fence permissions
    # -------------------------------------------------------------------------
    "ALTER TABLE flood_light_gateways ADD COLUMN IF NOT EXISTS channel_count INTEGER",
    "INSERT INTO permissions (resource, action, scope) VALUES ('electric_fence','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('electric_fence','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'ADMIN'
     AND (p.resource, p.action) IN (
        ('electric_fence','read'),
        ('electric_fence','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'OPERATOR'
     AND (p.resource, p.action) IN (
        ('electric_fence','read'),
        ('electric_fence','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    "INSERT INTO permissions (resource, action, scope) VALUES ('electric_fence_path','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('electric_fence_path','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'ADMIN'
     AND (p.resource, p.action) IN (
        ('electric_fence_path','read'),
        ('electric_fence_path','write')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    """
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM roles r
    JOIN permissions p
      ON r.name = 'OPERATOR'
     AND (p.resource, p.action) IN (
        ('electric_fence_path','read')
     )
    ON CONFLICT (role_id, permission_id) DO NOTHING
    """,

    # -------------------------------------------------------------------------
    # PIDS
    # -------------------------------------------------------------------------
    """
    ALTER TABLE pids_zone_upload_meta
    ADD COLUMN IF NOT EXISTS asset_id UUID
    REFERENCES assets(id)
    ON DELETE CASCADE
    """,

    # -------------------------------------------------------------------------
    # Access Control
    # -------------------------------------------------------------------------
    "ALTER TABLE access_doors ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE access_doors ADD COLUMN IF NOT EXISTS sync_status VARCHAR(64) DEFAULT 'synced'",
    "ALTER TABLE access_doors ADD COLUMN IF NOT EXISTS synced_at TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE access_doors ADD COLUMN IF NOT EXISTS admin_asset_id UUID",

    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS is_orphaned BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS capture_method VARCHAR(50)",
    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS device_picture_url TEXT",
    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS device_picture TEXT",
    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS device_picture_base64 TEXT",
    "ALTER TABLE access_events ADD COLUMN IF NOT EXISTS enrolled_picture_base64 TEXT",


    # -------------------------------------------------------------------------
    # Repair Electric Fence asset foreign keys
    # -------------------------------------------------------------------------
    "ALTER TABLE vms_cameras ADD COLUMN IF NOT EXISTS vms_config_id UUID REFERENCES vms_configurations(id) ON DELETE SET NULL",
    "DROP INDEX IF EXISTS uq_vms_camera_provider_id_null_config",
    "ALTER TABLE vms_camera_events ADD COLUMN IF NOT EXISTS source_provider VARCHAR(50)",
    "ALTER TABLE vms_camera_events ADD COLUMN IF NOT EXISTS vms_config_id UUID REFERENCES vms_configurations(id) ON DELETE SET NULL",
    "INSERT INTO permissions (resource, action, scope) VALUES ('alert_management','read','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO permissions (resource, action, scope) VALUES ('alert_management','write','GLOBAL') ON CONFLICT (resource, action) DO NOTHING",
    "INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r JOIN permissions p ON r.name = 'ADMIN' AND (p.resource, p.action) IN (('alert_management','read'),('alert_management','write')) ON CONFLICT (role_id, permission_id) DO NOTHING",
    "INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r JOIN permissions p ON r.name = 'OPERATOR' AND (p.resource, p.action) IN (('alert_management','read')) ON CONFLICT (role_id, permission_id) DO NOTHING",
    """
    DO $$
    DECLARE
        fk_tables TEXT[] := ARRAY[
            'electric_fence_paths',
            'electric_fence_profiles',
            'electric_fence_status'
        ];
        tbl TEXT;
        constraint_name_var TEXT;
    BEGIN
        FOREACH tbl IN ARRAY fk_tables LOOP

            -- Skip tables which are not present.
            IF to_regclass('public.' || tbl) IS NULL THEN
                CONTINUE;
            END IF;

            constraint_name_var := NULL;

            SELECT tc.constraint_name
            INTO constraint_name_var
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            WHERE tc.table_schema = 'public'
              AND tc.table_name = tbl
              AND tc.constraint_type = 'FOREIGN KEY'
              AND kcu.column_name = 'asset_id'
            LIMIT 1;

            IF constraint_name_var IS NOT NULL THEN
                EXECUTE format(
                    'ALTER TABLE %I DROP CONSTRAINT %I',
                    tbl,
                    constraint_name_var
                );
            END IF;

            EXECUTE format(
                'ALTER TABLE %I ADD CONSTRAINT %I '
                'FOREIGN KEY (asset_id) '
                'REFERENCES assets(id) ON DELETE CASCADE',
                tbl,
                tbl || '_asset_id_fkey'
            );

        END LOOP;
    END $$;
    """,
    "UPDATE alert_types SET module_id = 'CAMERA' WHERE module_id = 'VMS' AND code IN ('ANPR_DETECTED', 'PERSON_FALLEN', 'INTRUSION_DETECTED', 'LINE_CROSSING', 'MOTION_DETECTED', 'FIRE_DETECTED', 'CROWD_DETECTED')",
]


async def bootstrap_database(conn: AsyncConnection) -> None:
    """
    Bring the database schema into a usable state and seed essential data.

    Base.metadata.create_all() creates tables registered on SQLAlchemy Base
    which do not already exist. It does not drop existing tables or columns.
    """

    # Create tables that are present in SQLAlchemy metadata but absent from DB.
    await conn.run_sync(Base.metadata.create_all)

    # Apply safe/idempotent schema patches for existing deployments.
    try:
        await _apply_schema_patches(conn)
    except Exception as exc:
        print(f"[bootstrap] Schema patches had errors (non-fatal): {exc}")

    await _validate_critical_constraints(conn)

    await _bootstrap_base_roles(conn)
    await _bootstrap_admin_user(conn)
    await _bootstrap_operator_user(conn)

    try:
        await _bootstrap_default_receivers(conn)
    except Exception as exc:
        print(f"[bootstrap] Receiver bootstrap failed (non-fatal): {exc}")

    try:
        await _bootstrap_default_flood_lights(conn)
    except Exception as exc:
        print(f"[bootstrap] Floodlight bootstrap failed (non-fatal): {exc}")
    try:
        await _bootstrap_default_alert_severities(conn)
    except Exception as exc:
        print(f"[bootstrap] Alert severities bootstrap failed (non-fatal): {exc}")
    try:
        await _bootstrap_default_alert_types(conn)
    except Exception as exc:
        print(f"[bootstrap] Alert types bootstrap failed (non-fatal): {exc}")

async def _apply_schema_patches(conn: AsyncConnection) -> None:
    """
    Execute schema patches individually.

    Each patch receives its own savepoint so an optional/legacy table being
    absent does not cause the complete bootstrap transaction to fail.
    """

    for statement in SCHEMA_PATCH_STATEMENTS:
        try:
            await conn.execute(text("SAVEPOINT patch_sp"))
            await conn.execute(text(statement))
            await conn.execute(text("RELEASE SAVEPOINT patch_sp"))

        except Exception as exc:
            try:
                await conn.execute(text("ROLLBACK TO SAVEPOINT patch_sp"))
                await conn.execute(text("RELEASE SAVEPOINT patch_sp"))
            except Exception:
                pass

            print(
                f"[bootstrap] SKIP patch (non-fatal): "
                f"{str(exc)[:300]}"
            )


async def _validate_critical_constraints(conn: AsyncConnection) -> None:
    """
    Log whether critical DB constraints exist at startup.

    This makes important schema drift immediately visible in Uvicorn logs.
    """

    checks = [
        (
            "uq_assets_device_code",
            """
            SELECT 1
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = 'assets'
              AND constraint_name = 'uq_assets_device_code'
              AND constraint_type = 'UNIQUE'
            """,
            (
                "assets.device_code UNIQUE constraint — "
                "required for ON CONFLICT (device_code)"
            ),
        ),
        (
            "direction_finder_profiles.port",
            """
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'direction_finder_profiles'
              AND column_name = 'port'
            """,
            "direction_finder_profiles.port column",
        ),
    ]

    all_ok = True

    for name, query, description in checks:
        try:
            result = await conn.execute(text(query))
            exists = result.fetchone() is not None

            status = "OK" if exists else "MISSING"

            if not exists:
                all_ok = False

            print(
                f"[bootstrap] constraint check [{status}] "
                f"{description}"
            )

        except Exception as exc:
            print(
                f"[bootstrap] constraint check [ERROR] "
                f"{description}: {exc}"
            )
            all_ok = False

    if all_ok:
        print("[bootstrap] All critical constraints verified OK.")
    else:
        print(
            "[bootstrap] WARNING: Some critical constraints "
            "or columns are missing."
        )


async def _bootstrap_admin_user(conn: AsyncConnection) -> None:
    """
    Create the configured bootstrap ADMIN account if it does not already exist.
    """

    username = (settings.ADMIN_BOOTSTRAP_USERNAME or "").strip()
    password = settings.ADMIN_BOOTSTRAP_PASSWORD or ""
    email = (settings.ADMIN_BOOTSTRAP_EMAIL or "").strip()

    if not username or not password:
        return

    if not email:
        email = f"{username}@c2.local"

    admin_role_row = await conn.execute(
        text(
            """
            SELECT id
            FROM roles
            WHERE name = 'ADMIN'
            LIMIT 1
            """
        )
    )

    admin_role_id = admin_role_row.scalar_one_or_none()

    if admin_role_id is None:
        return

    existing_user_row = await conn.execute(
        text(
            """
            SELECT id
            FROM users
            WHERE lower(username) = lower(:username) OR lower(email) = lower(:email)
            LIMIT 1
            """
        ),
        {
            "username": username,
            "email": email,
        },
    )

    if existing_user_row.scalar_one_or_none() is not None:
        return

    await conn.execute(
        text(
            """
            INSERT INTO users (id, username, email, hashed_password, is_active, role_id)
            VALUES (:id, :username, :email, :hashed_password, true, :role_id)
            """
        ),
        {
            "id": uuid.uuid4(),
            "username": username,
            "email": email,
            "hashed_password": hash_password(password),
            "role_id": admin_role_id,
        },
    )

    print(
        f"[bootstrap] Created bootstrap ADMIN user: {username}"
    )


async def _bootstrap_base_roles(conn: AsyncConnection) -> None:
    """
    Ensure the application's base roles exist.
    """

    await conn.execute(
        text(
            """
            INSERT INTO roles (name)
            VALUES ('ADMIN')
            ON CONFLICT (name) DO NOTHING
            """
        )
    )

    await conn.execute(
        text(
            """
            INSERT INTO roles (name)
            VALUES ('OPERATOR')
            ON CONFLICT (name) DO NOTHING
            """
        )
    )


async def _bootstrap_operator_user(conn: AsyncConnection) -> None:
    """
    Create the development bootstrap OPERATOR account if configured.
    """

    username = (
        (settings.OPERATOR_BOOTSTRAP_USERNAME or "").strip()
        or "operator"
    )

    password = (
        settings.OPERATOR_BOOTSTRAP_PASSWORD
        or "password"
    )

    email = (
        (settings.OPERATOR_BOOTSTRAP_EMAIL or "").strip()
        or "operator@c2.local"
    )

    is_development = (
        (settings.ENVIRONMENT or "").lower() == "development"
    )

    if (
        not is_development
        and settings.OPERATOR_BOOTSTRAP_PASSWORD is None
    ):
        return

    operator_role_row = await conn.execute(
        text(
            """
            SELECT id
            FROM roles
            WHERE name = 'OPERATOR'
            LIMIT 1
            """
        )
    )

    operator_role_id = operator_role_row.scalar_one_or_none()

    if operator_role_id is None:
        return

    existing_user_row = await conn.execute(
        text(
            """
            SELECT id
            FROM users
            WHERE lower(username) = lower(:username) OR lower(email) = lower(:email)
            LIMIT 1
            """
        ),
        {
            "username": username,
            "email": email,
        },
    )

    if existing_user_row.scalar_one_or_none() is not None:
        return

    await conn.execute(
        text(
            """
            INSERT INTO users (id, username, email, hashed_password, is_active, role_id)
            VALUES (:id, :username, :email, :hashed_password, true, :role_id)
            """
        ),
        {
            "id": uuid.uuid4(),
            "username": username,
            "email": email,
            "hashed_password": hash_password(password),
            "role_id": operator_role_id,
        },
    )

    print(
        f"[bootstrap] Created bootstrap OPERATOR user: {username}"
    )


async def _bootstrap_default_receivers(
    conn: AsyncConnection,
) -> None:
    """
    Seed five standard static Direction Finder receiver locations.
    """

    receivers_to_seed = [
        {
            "id": uuid.UUID(
                "00000000-0000-0000-0000-000000000001"
            ),
            "name": "ITANAGAR",
            "latitude": 27.0848,
            "longitude": 93.6050,
            "altitude": 320.0,
            "status": "ONLINE",
            "connection_status": "ONLINE",
            "receiver_type": "DF_RECEIVER",
            "ip_address": "192.168.10.11",
            "description": (
                "Itanagar Base DF Receiver Station"
            ),
        },
        {
            "id": uuid.UUID(
                "00000000-0000-0000-0000-000000000002"
            ),
            "name": "ALONG",
            "latitude": 28.0000,
            "longitude": 95.0000,
            "altitude": 270.0,
            "status": "ONLINE",
            "connection_status": "ONLINE",
            "receiver_type": "DF_RECEIVER",
            "ip_address": "192.168.10.12",
            "description": (
                "Along Outpost DF Receiver"
            ),
        },
        {
            "id": uuid.UUID(
                "00000000-0000-0000-0000-000000000003"
            ),
            "name": "TEZU",
            "latitude": 27.9167,
            "longitude": 96.1667,
            "altitude": 190.0,
            "status": "OFFLINE",
            "connection_status": "OFFLINE",
            "receiver_type": "DF_RECEIVER",
            "ip_address": "192.168.10.13",
            "description": (
                "Tezu Valley DF Receiver"
            ),
        },
        {
            "id": uuid.UUID(
                "00000000-0000-0000-0000-000000000004"
            ),
            "name": "WALONG",
            "latitude": 27.9000,
            "longitude": 96.1833,
            "altitude": 1080.0,
            "status": "ONLINE",
            "connection_status": "ONLINE",
            "receiver_type": "DF_RECEIVER",
            "ip_address": "192.168.10.14",
            "description": (
                "Walong Northern Sector DF Receiver"
            ),
        },
        {
            "id": uuid.UUID(
                "00000000-0000-0000-0000-000000000005"
            ),
            "name": "RONGLI",
            "latitude": 27.6000,
            "longitude": 95.0000,
            "altitude": 1400.0,
            "status": "ONLINE",
            "connection_status": "ONLINE",
            "receiver_type": "DF_RECEIVER",
            "ip_address": "192.168.10.15",
            "description": (
                "Rongli Pass DF Receiver"
            ),
        },
    ]

    # Check once before iterating.
    try:
        table_check = await conn.execute(
            text(
                """
                SELECT 1
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name = 'receivers'
                """
            )
        )

        if table_check.fetchone() is None:
            print(
                "[bootstrap] receivers table does not exist yet. "
                "Skipping seed."
            )
            return

    except Exception:
        return

    for receiver in receivers_to_seed:
        exists_row = await conn.execute(
            text(
                """
                SELECT id
                FROM receivers
                WHERE name = :name
                   OR id = :id
                LIMIT 1
                """
            ),
            {
                "name": receiver["name"],
                "id": receiver["id"],
            },
        )

        if exists_row.fetchone() is not None:
            continue

        await conn.execute(
            text(
                """
                INSERT INTO receivers (
                    id,
                    name,
                    receiver_type,
                    latitude,
                    longitude,
                    altitude,
                    status,
                    connection_status,
                    ip_address,
                    description,
                    heartbeat_timestamp,
                    last_seen
                )
                VALUES (
                    :id,
                    :name,
                    :receiver_type,
                    :latitude,
                    :longitude,
                    :altitude,
                    :status,
                    :connection_status,
                    :ip_address,
                    :description,
                    NOW(),
                    NOW()
                )
                """
            ),
            receiver,
        )

        print(
            "[bootstrap] Seeded default receiver location: "
            f"{receiver['name']}"
        )


async def _bootstrap_default_flood_lights(
    conn: AsyncConnection,
) -> None:
    """
    Seed default Flood Light Gateway, 24 perimeter lights,
    and six perimeter zones.
    """

    try:
        table_check = await conn.execute(
            text(
                """
                SELECT 1
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name = 'flood_light_gateways'
                """
            )
        )

        if table_check.fetchone() is None:
            return

    except Exception:
        return

    # ---------------------------------------------------------------------
    # 1. Gateway
    # ---------------------------------------------------------------------
    gateway_row = await conn.execute(
        text(
            """
            SELECT id
            FROM flood_light_gateways
            WHERE gateway_id = 'GW-01'
            LIMIT 1
            """
        )
    )

    gateway_id = gateway_row.scalar_one_or_none()

    if gateway_id is None:
        gateway_id = uuid.uuid4()

        reporting_config = {
            "fmt": 0,
            "co": 1,
            "chg_pct": 5,
            "lp_ms": 60000,
            "gw_ms": 60000,
            "grp_ms": 120000,
        }

        # Do not place JSON containing ":" directly inside sqlalchemy.text().
        # SQLAlchemy interprets ":value" as bind placeholders.
        await conn.execute(
            text(
                """
                INSERT INTO flood_light_gateways (
                    id,
                    site_id,
                    gateway_id,
                    name,
                    status,
                    auto_registered,
                    reporting_config,
                    created_at,
                    updated_at
                )
                VALUES (
                    :id,
                    'SITE-01',
                    'GW-01',
                    'ModEdge Gateway',
                    'ONLINE',
                    TRUE,
                    CAST(:reporting_config AS jsonb),
                    NOW(),
                    NOW()
                )
                """
            ),
            {
                "id": gateway_id,
                "reporting_config": json.dumps(
                    reporting_config
                ),
            },
        )

        print(
            "[bootstrap] Seeded default Flood Light Gateway: "
            "GW-01"
        )

    # ---------------------------------------------------------------------
    # 2. 24 Perimeter Lights
    # ---------------------------------------------------------------------
    lights_data = [
        # Zone 1
        (
            "1",
            "North Perimeter Light 01",
            True,
            100,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "2",
            "North Perimeter Light 02",
            True,
            90,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "3",
            "North Perimeter Light 03",
            True,
            85,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "4",
            "North Perimeter Light 04",
            False,
            0,
            0,
            True,
            False,
            False,
            False,
            False,
        ),

        # Zone 2
        (
            "5",
            "East Perimeter Light 01",
            True,
            80,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "6",
            "East Perimeter Light 02",
            True,
            75,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "7",
            "East Perimeter Light 03",
            True,
            90,
            0,
            True,
            True,
            True,
            False,
            False,
        ),
        (
            "8",
            "East Perimeter Light 04",
            True,
            85,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "9",
            "East Perimeter Light 05",
            False,
            0,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "10",
            "East Perimeter Light 06",
            False,
            0,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "11",
            "East Perimeter Light 07",
            True,
            80,
            0,
            True,
            False,
            False,
            False,
            False,
        ),

        # Zone 3
        (
            "12",
            "South Perimeter Light 01",
            True,
            100,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "13",
            "South Perimeter Light 02",
            True,
            90,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "14",
            "South Perimeter Light 03",
            True,
            80,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "15",
            "South Perimeter Light 04",
            True,
            85,
            0,
            True,
            False,
            False,
            False,
            False,
        ),

        # Zone 4
        (
            "16",
            "West Perimeter Light 01",
            True,
            70,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "17",
            "West Perimeter Light 02",
            False,
            0,
            0,
            True,
            False,
            False,
            False,
            True,
        ),
        (
            "18",
            "West Perimeter Light 03",
            True,
            85,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "19",
            "West Perimeter Light 04",
            False,
            0,
            0,
            True,
            False,
            False,
            False,
            False,
        ),

        # Zone 5
        (
            "20",
            "Inner Area Light 01",
            True,
            95,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "21",
            "Inner Area Light 02",
            True,
            90,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "22",
            "Inner Area Light 03",
            True,
            80,
            0,
            True,
            False,
            False,
            False,
            False,
        ),

        # Zone 6
        (
            "23",
            "Watch Tower Light 01",
            True,
            100,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
        (
            "24",
            "Watch Tower Light 02",
            True,
            100,
            0,
            True,
            False,
            False,
            False,
            False,
        ),
    ]

    for (
        light_id,
        name,
        power,
        brightness_pct,
        mode_value,
        fencing_enabled,
        fencing_triggered,
        motion_detected,
        occupancy,
        fault,
    ) in lights_data:

        existing_light = await conn.execute(
            text(
                """
                SELECT id
                FROM flood_lights
                WHERE gateway_id = :gateway_id
                  AND light_id = :light_id
                LIMIT 1
                """
            ),
            {
                "gateway_id": gateway_id,
                "light_id": light_id,
            },
        )

        if existing_light.fetchone() is not None:
            continue

        await conn.execute(
            text(
                """
                INSERT INTO flood_lights (
                    id,
                    gateway_id,
                    light_id,
                    name,
                    power,
                    brightness_pct,
                    mode,
                    fencing_enabled,
                    fencing_triggered,
                    motion_detected,
                    occupancy,
                    fault,
                    created_at,
                    updated_at
                )
                VALUES (
                    :id,
                    :gateway_id,
                    :light_id,
                    :name,
                    :power,
                    :brightness_pct,
                    :mode_value,
                    :fencing_enabled,
                    :fencing_triggered,
                    :motion_detected,
                    :occupancy,
                    :fault,
                    NOW(),
                    NOW()
                )
                """
            ),
            {
                "id": uuid.uuid4(),
                "gateway_id": gateway_id,
                "light_id": light_id,
                "name": name,
                "power": power,
                "brightness_pct": brightness_pct,
                "mode_value": mode_value,
                "fencing_enabled": fencing_enabled,
                "fencing_triggered": fencing_triggered,
                "motion_detected": motion_detected,
                "occupancy": occupancy,
                "fault": fault,
            },
        )

    # ---------------------------------------------------------------------
    # 3. Six Perimeter Zones / Groups
    # ---------------------------------------------------------------------
    zones_data = [
        (
            "zone-1",
            "North Perimeter",
            ["1", "2", "3", "4"],
        ),
        (
            "zone-2",
            "East Perimeter",
            ["5", "6", "7", "8", "9", "10", "11"],
        ),
        (
            "zone-3",
            "South Perimeter",
            ["12", "13", "14", "15"],
        ),
        (
            "zone-4",
            "West Perimeter",
            ["16", "17", "18", "19"],
        ),
        (
            "zone-5",
            "Inner Area",
            ["20", "21", "22"],
        ),
        (
            "zone-6",
            "Watch Tower",
            ["23", "24"],
        ),
    ]

    for group_id, group_name, members in zones_data:

        existing_group = await conn.execute(
            text(
                """
                SELECT id
                FROM flood_light_groups
                WHERE gateway_id = :gateway_id
                  AND group_id = :group_id
                LIMIT 1
                """
            ),
            {
                "gateway_id": gateway_id,
                "group_id": group_id,
            },
        )

        if existing_group.fetchone() is not None:
            continue

        await conn.execute(
            text(
                """
                INSERT INTO flood_light_groups (
                    id,
                    gateway_id,
                    group_id,
                    name,
                    members,
                    provisioning_status,
                    created_at,
                    updated_at
                )
                VALUES (
                    :id,
                    :gateway_id,
                    :group_id,
                    :group_name,
                    CAST(:members AS jsonb),
                    'provisioned',
                    NOW(),
                    NOW()
                )
                """
            ),
            {
                "id": uuid.uuid4(),
                "gateway_id": gateway_id,
                "group_id": group_id,
                "group_name": group_name,
                "members": json.dumps(members),
            },
        )

    print(
        "[bootstrap] Seeded default 24 Flood Lights and 6 Zones."
    )

async def _bootstrap_default_alert_severities(conn: AsyncConnection) -> None:
    """
    Seed default alert severities (Critical, High, Medium, Low) into the database if not present.
    """
    try:
        tbl_check = await conn.execute(
            text("SELECT 1 FROM information_schema.tables WHERE table_name = 'alert_severities'")
        )
        if tbl_check.fetchone() is None:
            return
    except Exception:
        return

    defaults = [
        ("Critical", "CRITICAL", 1, "#EF4444", "Critical level alerts requiring immediate operational intervention"),
        ("High", "HIGH", 2, "#F97316", "High priority alerts indicating serious events or anomalies"),
        ("Medium", "MEDIUM", 3, "#EAB308", "Medium priority alerts indicating events of operational interest"),
        ("Low", "LOW", 4, "#3B82F6", "Low priority informational or routine notifications"),
    ]

    for name, code, priority, color, desc in defaults:
        exists = await conn.execute(
            text("SELECT id FROM alert_severities WHERE code = :code OR name = :name LIMIT 1"),
            {"code": code, "name": name}
        )
        if exists.fetchone() is None:
            await conn.execute(
                text(
                    """
                    INSERT INTO alert_severities (id, name, code, priority, color, description, is_active, created_at, updated_at)
                    VALUES (:id, :name, :code, :priority, :color, :description, TRUE, NOW(), NOW())
                    ON CONFLICT (code) DO NOTHING
                    """
                ),
                {
                    "id": uuid.uuid4(),
                    "name": name,
                    "code": code,
                    "priority": priority,
                    "color": color,
                    "description": desc,
                }
            )
            print(f"[bootstrap] Seeded default alert severity: {name} ({code}, priority={priority})")


async def _bootstrap_default_alert_types(conn: AsyncConnection) -> None:
    """
    Seed predefined canonical alert types for ALL 13 C2 Platform modules.
    Idempotent: preserves existing AlertTypes and severity configurations.
    """
    try:
        tbl_check = await conn.execute(
            text("SELECT 1 FROM information_schema.tables WHERE table_name = 'alert_types'")
        )
        if tbl_check.fetchone() is None:
            return
    except Exception:
        return

    # First reassign any legacy VMS camera alert types to CAMERA
    try:
        await conn.execute(
            text(
                """
                UPDATE alert_types
                SET module_id = 'CAMERA'
                WHERE module_id = 'VMS'
                  AND code IN (
                    'ANPR_DETECTED', 'PERSON_FALLEN', 'INTRUSION_DETECTED',
                    'LINE_CROSSING', 'MOTION_DETECTED', 'FIRE_DETECTED', 'CROWD_DETECTED',
                    'CAMERA_OFFLINE', 'CAMERA_TAMPERING'
                  )
                """
            )
        )
    except Exception:
        pass

    from app.core.module_registry import MODULE_ALERT_TYPES

    # Pre-fetch existing severities by uppercase code
    sev_rows = await conn.execute(
        text("SELECT code, id FROM alert_severities")
    )
    sev_map = {row[0].upper(): row[1] for row in sev_rows.fetchall() if row[0]}

    # Fallback to LOW or first available severity
    fallback_sev_id = sev_map.get("LOW") or (next(iter(sev_map.values())) if sev_map else None)

    for module_id, type_list in MODULE_ALERT_TYPES.items():
        for item in type_list:
            name = item["name"]
            code = item["code"]
            default_sev_code = item["default_severity"].upper()
            desc = item["description"]

            exists = await conn.execute(
                text("SELECT id FROM alert_types WHERE code = :code LIMIT 1"),
                {"code": code}
            )
            if exists.fetchone() is None:
                sev_id = sev_map.get(default_sev_code, fallback_sev_id)
                if sev_id:
                    await conn.execute(
                        text(
                            """
                            INSERT INTO alert_types (id, module_id, name, code, severity_id, description, is_active, created_at, updated_at)
                            VALUES (:id, :module_id, :name, :code, :sev_id, :desc, TRUE, NOW(), NOW())
                            ON CONFLICT (code) DO NOTHING
                            """
                        ),
                        {
                            "id": uuid.uuid4(),
                            "module_id": module_id,
                            "name": name,
                            "code": code,
                            "sev_id": sev_id,
                            "desc": desc,
                        }
                    )
                    print(f"[bootstrap] Seeded default alert type: {name} ({code}) -> {module_id}")


async def _bootstrap_default_camera_alert_types(conn: AsyncConnection) -> None:
    """
    Backwards-compatible alias for _bootstrap_default_alert_types.
    """
    await _bootstrap_default_alert_types(conn)


