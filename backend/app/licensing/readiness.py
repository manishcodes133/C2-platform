"""Read-only release checks; never repair a live database during application startup."""
from sqlalchemy import text


REQUIRED_TRIGGERS = {
    'installation_asset_quota': {
        'table': 'assets',
        'function': 'enforce_installation_quota',
    },
    'installation_user_quota': {
        'table': 'users',
        'function': 'enforce_installation_quota',
    },
    'installation_asset_truncate': {
        'table': 'assets',
        'function': 'reject_inventory_truncate',
    },
    'installation_user_truncate': {
        'table': 'users',
        'function': 'reject_inventory_truncate',
    },
}

REQUIRED_FUNCTIONS = {'enforce_installation_quota', 'reject_inventory_truncate'}


async def check_schema(db):
    # 1. Check required licensing tables
    tables = {
        'installation_license', 'installation_license_history', 'installation_license_usage',
        'installation_license_pending', 'installation_license_state', 'installation_license_revocations'
    }
    present_tables = set((await db.execute(text("SELECT tablename FROM pg_tables WHERE schemaname=current_schema()"))).scalars())
    missing_tables = tables - present_tables
    if missing_tables:
        raise RuntimeError(f"Explicit licensing migration required: missing tables {sorted(missing_tables)}")

    # 2. Check required trigger functions exist in current schema
    present_functions = set((await db.execute(text(
        "SELECT proname FROM pg_proc p "
        "JOIN pg_namespace n ON n.oid = p.pronamespace "
        "WHERE n.nspname = current_schema() "
        "  AND proname IN ('enforce_installation_quota', 'reject_inventory_truncate')"
    ))).scalars())
    missing_functions = REQUIRED_FUNCTIONS - present_functions
    if missing_functions:
        raise RuntimeError(f"Licensing triggers missing or disabled: missing trigger functions {sorted(missing_functions)}")

    # 3. Check required triggers, their tables, enabled status, and associated functions
    query = text("""
        SELECT
            t.tgname AS trigger_name,
            c.relname AS table_name,
            t.tgenabled AS enabled,
            p.proname AS function_name
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal
          AND n.nspname = current_schema()
          AND c.relname IN ('assets', 'users')
    """)
    rows = (await db.execute(query)).mappings().all()
    triggers_by_name = {row['trigger_name']: row for row in rows}

    diagnostics = []
    for tgname, spec in REQUIRED_TRIGGERS.items():
        if tgname not in triggers_by_name:
            diagnostics.append(f"Trigger '{tgname}' is missing on table '{spec['table']}'")
            continue
        actual = triggers_by_name[tgname]
        if actual['table_name'] != spec['table']:
            diagnostics.append(f"Trigger '{tgname}' is attached to table '{actual['table_name']}', expected '{spec['table']}'")
        # In PostgreSQL tgenabled: 'O' = origin/local (enabled), 'A' = always (enabled), 'R' = replica, 'D' = disabled
        enabled_val = actual['enabled'].decode('ascii') if isinstance(actual['enabled'], bytes) else str(actual['enabled'])
        if enabled_val not in ('O', 'A'):
            diagnostics.append(f"Trigger '{tgname}' on table '{spec['table']}' is disabled (status '{enabled_val}')")
        if actual['function_name'] != spec['function']:
            diagnostics.append(f"Trigger '{tgname}' executes function '{actual['function_name']}', expected '{spec['function']}'")

    if diagnostics:
        raise RuntimeError(f"Licensing triggers missing or disabled: {'; '.join(diagnostics)}")

    # 4. Check license counters against live entity counts
    usage = dict((await db.execute(text('SELECT resource, used FROM installation_license_usage'))).all())
    counts = (await db.execute(text('SELECT (SELECT count(*) FROM assets) AS assets, (SELECT count(*) FROM users) AS users'))).mappings().one()
    if usage != dict(counts):
        raise RuntimeError(f"License counters require maintenance reconciliation: usage={usage}, counts={dict(counts)}")

    # 5. Check activated_at column in installation_license_history
    if not (await db.execute(text(
        "SELECT 1 FROM information_schema.columns "
        "WHERE table_name='installation_license_history' AND column_name='activated_at' AND table_schema=current_schema()"
    ))).first():
        raise RuntimeError('License history migration required: missing activated_at column in installation_license_history')


async def check_runtime_role(db):
    role = (await db.execute(text('SELECT rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user'))).mappings().one()
    if any(role.values()):
        raise RuntimeError('Runtime database role has administrative privileges')
    if (await db.execute(text("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relname IN ('assets','users','installation_license_usage') AND pg_has_role(current_user,c.relowner,'USAGE')"))).first():
        raise RuntimeError('Runtime role must not own protected tables or inherit their owner')
    if (await db.execute(text("SELECT has_schema_privilege(current_user,current_schema(),'CREATE')"))).scalar_one():
        raise RuntimeError('Runtime role must not have schema CREATE privilege')
    if (await db.execute(text("SELECT has_table_privilege(current_user,'installation_license_usage','UPDATE') OR has_table_privilege(current_user,'installation_license_usage','TRUNCATE')"))).scalar_one():
        raise RuntimeError('Runtime role must not mutate license counters directly')
