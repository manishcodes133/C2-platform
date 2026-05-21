#!/usr/bin/env python3
"""
init_db.py
==========
Creates all tables from SQLAlchemy ORM models directly into the database.
Use this for fresh development database setup instead of broken migrations.

Usage:
    cd backend
    python scripts/init_db.py

Requires:
    - PostgreSQL running on localhost:5432
    - Database c2db exists
    - User c2user with password postgres
    - PostGIS extension enabled
"""

import sys
from pathlib import Path

# Ensure backend/ is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database import sync_engine, Base

# Import ALL models so they register with Base.metadata
import app.models  # noqa: F401


def main():
    print("=" * 60)
    print("  C2 Platform — Database Initialization")
    print("=" * 60)
    print(f"\nEngine URL: {sync_engine.url}")
    print(f"Tables in metadata: {len(Base.metadata.tables)}")

    # Ensure PostGIS extensions exist
    from sqlalchemy import text
    with sync_engine.connect() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis_topology"))
        conn.commit()
        print("\n✅ PostGIS extensions ensured")

    # Create all tables
    print("\nCreating tables...")
    Base.metadata.create_all(bind=sync_engine)

    # Verify
    from sqlalchemy import inspect
    inspector = inspect(sync_engine)
    tables = sorted(inspector.get_table_names())
    print(f"\n✅ {len(tables)} tables created successfully:\n")
    for t in tables:
        print(f"   • {t}")

    # Seed essential data (roles, permissions, admin user)
    print("\n" + "-" * 60)
    print("Seeding essential data...")
    with sync_engine.connect() as conn:
        # Roles
        conn.execute(text("""
            INSERT INTO roles (name, level) VALUES
                ('ADMIN', 10),
                ('OPERATOR', 5),
                ('OPERATOR2', 3),
                ('SUPERVISOR', 7)
            ON CONFLICT (name) DO NOTHING
        """))

        # Core permissions
        perms = [
            ('assets', 'read'), ('assets', 'write'),
            ('rf', 'read'), ('rf', 'write'),
            ('sms', 'read'), ('sms', 'write'),
            ('sms_threat', 'read'), ('sms_threat', 'write'),
            ('tcp_listener', 'read'), ('tcp_listener', 'write'),
            ('telecom', 'read'), ('telecom', 'write'),
            ('users', 'read'), ('users', 'write'),
            ('roles', 'read'), ('roles', 'write'),
            ('permissions', 'read'), ('permissions', 'write'),
            ('jammer', 'read'), ('jammer', 'write'),
            ('direction_finder', 'read'), ('direction_finder', 'write'),
            ('crfs', 'read'), ('crfs', 'write'), ('crfs', 'replay'),
            ('decodio', 'read'), ('decodio', 'write'),
            ('audit', 'read'),
            ('geospatial', 'read'), ('geospatial', 'write'),
        ]
        for resource, action in perms:
            conn.execute(text(
                "INSERT INTO permissions (resource, action, scope) "
                "VALUES (:r, :a, 'GLOBAL') ON CONFLICT (resource, action) DO NOTHING"
            ), {"r": resource, "a": action})

        # Assign all permissions to ADMIN
        conn.execute(text("""
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
            WHERE r.name = 'ADMIN'
            ON CONFLICT (role_id, permission_id) DO NOTHING
        """))

        # Assign read permissions to OPERATOR
        conn.execute(text("""
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
            WHERE r.name = 'OPERATOR' AND p.action = 'read'
            ON CONFLICT (role_id, permission_id) DO NOTHING
        """))
        # Also give OPERATOR write on sms, tcp_listener, assets
        conn.execute(text("""
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id FROM roles r JOIN permissions p
                ON (p.resource, p.action) IN (
                    ('sms','write'),('sms_threat','write'),
                    ('tcp_listener','write'),('assets','write')
                )
            WHERE r.name = 'OPERATOR'
            ON CONFLICT (role_id, permission_id) DO NOTHING
        """))

        # Admin user
        from app.core.security import hash_password
        admin_hash = hash_password("password")
        conn.execute(text("""
            INSERT INTO users (id, username, email, hashed_password, role_id, is_active)
            VALUES (
                gen_random_uuid(),
                'admin',
                'admin@c2.local',
                :pw,
                (SELECT id FROM roles WHERE name = 'ADMIN'),
                TRUE
            ) ON CONFLICT (username) DO NOTHING
        """), {"pw": admin_hash})

        # Operator user
        operator_hash = hash_password("password")
        conn.execute(text("""
            INSERT INTO users (id, username, email, hashed_password, role_id, is_active)
            VALUES (
                gen_random_uuid(),
                'operator',
                'operator@c2.local',
                :pw,
                (SELECT id FROM roles WHERE name = 'OPERATOR'),
                TRUE
            ) ON CONFLICT (username) DO NOTHING
        """), {"pw": operator_hash})

        # Decodio config (required by startup)
        conn.execute(text("""
            INSERT INTO decodio_api_config (id, enabled, host, port,
                connect_timeout_seconds, read_timeout_seconds,
                heartbeat_interval_seconds, ack_timeout_seconds,
                reconnect_max_seconds, json_format, event_aliases)
            VALUES (1, FALSE, '127.0.0.1', 9100, 5.0, 45.0, 15, 8.0, 60, 'auto', '{}'::jsonb)
            ON CONFLICT (id) DO NOTHING
        """))

        conn.commit()

    print("✅ Seed data inserted (roles, permissions, admin, operator, decodio config)")
    print("\n" + "=" * 60)
    print("  ✅ DATABASE READY")
    print("=" * 60)
    print("\nNext steps:")
    print("  1. Stamp alembic:  alembic stamp head")
    print("  2. Start backend:  uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload")
    print("  3. Login:          admin / password")


if __name__ == "__main__":
    main()
