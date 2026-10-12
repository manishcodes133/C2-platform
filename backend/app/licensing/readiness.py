"""Read-only release checks; never repair a live database during application startup."""
from sqlalchemy import text


async def check_schema(db):
    tables = {'installation_license', 'installation_license_history', 'installation_license_usage',
              'installation_license_pending', 'installation_license_state', 'installation_license_revocations'}
    present = set((await db.execute(text("SELECT tablename FROM pg_tables WHERE schemaname=current_schema()"))).scalars())
    if not tables <= present:
        raise RuntimeError('Explicit licensing migration required')
    triggers = set((await db.execute(text("SELECT t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND t.tgenabled='O' AND n.nspname=current_schema() AND c.relname IN ('assets','users')"))).scalars())
    if not {'installation_asset_quota', 'installation_user_quota', 'installation_asset_truncate', 'installation_user_truncate'} <= triggers:
        raise RuntimeError('Licensing triggers missing or disabled')
    usage = dict((await db.execute(text('SELECT resource, used FROM installation_license_usage'))).all())
    counts = (await db.execute(text('SELECT (SELECT count(*) FROM assets) AS assets, (SELECT count(*) FROM users) AS users'))).mappings().one()
    if usage != dict(counts):
        raise RuntimeError('License counters require maintenance reconciliation')
    if not (await db.execute(text("SELECT 1 FROM information_schema.columns WHERE table_name='installation_license_history' AND column_name='activated_at' AND table_schema=current_schema()"))).first():
        raise RuntimeError('License history migration required')


async def check_runtime_role(db):
    role=(await db.execute(text('SELECT rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user'))).mappings().one()
    if any(role.values()):
        raise RuntimeError('Runtime database role has administrative privileges')
    if (await db.execute(text("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relname IN ('assets','users','installation_license_usage') AND pg_has_role(current_user,c.relowner,'USAGE')"))).first():
        raise RuntimeError('Runtime role must not own protected tables or inherit their owner')
    if (await db.execute(text("SELECT has_schema_privilege(current_user,current_schema(),'CREATE')"))).scalar_one():
        raise RuntimeError('Runtime role must not have schema CREATE privilege')
    if (await db.execute(text("SELECT has_table_privilege(current_user,'installation_license_usage','UPDATE') OR has_table_privilege(current_user,'installation_license_usage','TRUNCATE')"))).scalar_one():
        raise RuntimeError('Runtime role must not mutate license counters directly')
