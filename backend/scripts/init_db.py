#!/usr/bin/env python3
"""Create all tables from ORM models + seed essential data."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text, inspect
from app.database import sync_engine, Base
import app.models  # noqa: F401 — registers all models

def main():
    print(f"Engine: {sync_engine.url}")
    print(f"Models: {len(Base.metadata.tables)} tables")

    # Ensure PostGIS
    with sync_engine.connect() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis_topology"))
        conn.commit()

    # Create all tables
    Base.metadata.create_all(bind=sync_engine)

    # Verify
    tables = sorted(inspect(sync_engine).get_table_names())
    print(f"\n✅ {len(tables)} tables exist")

    # Seed
    from app.core.security import hash_password
    with sync_engine.connect() as conn:
        conn.execute(text("INSERT INTO roles (name, level) VALUES ('ADMIN',10),('OPERATOR',5),('OPERATOR2',3),('SUPERVISOR',7) ON CONFLICT (name) DO NOTHING"))
        perms = [('assets','read'),('assets','write'),('rf','read'),('rf','write'),('sms','read'),('sms','write'),('sms_threat','read'),('sms_threat','write'),('tcp_listener','read'),('tcp_listener','write'),('telecom','read'),('telecom','write'),('users','read'),('users','write'),('roles','read'),('roles','write'),('permissions','read'),('permissions','write'),('jammer','read'),('jammer','write'),('direction_finder','read'),('direction_finder','write'),('crfs','read'),('crfs','write'),('crfs','replay'),('decodio','read'),('decodio','write'),('audit','read'),('geospatial','read'),('geospatial','write')]
        for r, a in perms:
            conn.execute(text("INSERT INTO permissions (resource,action,scope) VALUES (:r,:a,'GLOBAL') ON CONFLICT (resource,action) DO NOTHING"), {"r":r,"a":a})
        conn.execute(text("INSERT INTO role_permissions (role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='ADMIN' ON CONFLICT DO NOTHING"))
        conn.execute(text("INSERT INTO role_permissions (role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='OPERATOR' AND p.action='read' ON CONFLICT DO NOTHING"))
        pw = hash_password("password")
        conn.execute(text("INSERT INTO users (id,username,email,hashed_password,role_id,is_active) VALUES (gen_random_uuid(),'admin','admin@c2.local',:pw,(SELECT id FROM roles WHERE name='ADMIN'),TRUE) ON CONFLICT (username) DO NOTHING"), {"pw":pw})
        conn.execute(text("INSERT INTO users (id,username,email,hashed_password,role_id,is_active) VALUES (gen_random_uuid(),'operator','operator@c2.local',:pw,(SELECT id FROM roles WHERE name='OPERATOR'),TRUE) ON CONFLICT (username) DO NOTHING"), {"pw":pw})
        conn.execute(text("INSERT INTO decodio_api_config (id,enabled,host,port,connect_timeout_seconds,read_timeout_seconds,heartbeat_interval_seconds,ack_timeout_seconds,reconnect_max_seconds,json_format,event_aliases) VALUES (1,FALSE,'127.0.0.1',9100,5.0,45.0,15,8.0,60,'auto','{}'::jsonb) ON CONFLICT (id) DO NOTHING"))
        conn.commit()

    print("✅ Seed data inserted")
    print("✅ DATABASE READY — run: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload")

if __name__ == "__main__":
    main()
