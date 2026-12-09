"""Read-only database readiness checks; never repair a live database at startup."""
from sqlalchemy import text


async def check_runtime_role(db):
    role = (await db.execute(text('SELECT rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user'))).mappings().one()
    if any(role.values()):
        raise RuntimeError('Runtime database role has administrative privileges')
    if (await db.execute(text("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relname IN ('assets','users') AND pg_has_role(current_user,c.relowner,'USAGE')"))).first():
        raise RuntimeError('Runtime role must not own protected tables or inherit their owner')
    if (await db.execute(text("SELECT has_schema_privilege(current_user,current_schema(),'CREATE')"))).scalar_one():
        raise RuntimeError('Runtime role must not have schema CREATE privilege')
