"""Generate an idempotent alert-management repair for a database owner to apply."""
import uuid
import contextlib
import sys
from sqlalchemy import select
from sqlalchemy.schema import CreateTable, CreateIndex
from sqlalchemy.dialects import postgresql
with contextlib.redirect_stdout(sys.stderr):
    from app.models import AlertSeverity, AlertType
    from app.services.alert_management_service import DEFAULT_SEVERITIES
    from app.core.module_registry import MODULE_ALERT_TYPES

dialect = postgresql.dialect()
def emit(statement):
    print(str(statement.compile(dialect=dialect, compile_kwargs={'literal_binds': True})) + ';')

print('BEGIN;')
for model in (AlertSeverity, AlertType):
    emit(CreateTable(model.__table__, if_not_exists=True))
    for index in sorted(model.__table__.indexes, key=lambda item: item.name):
        emit(CreateIndex(index, if_not_exists=True))
for severity in DEFAULT_SEVERITIES:
    emit(postgresql.insert(AlertSeverity.__table__).values(id=uuid.uuid4(), **severity).on_conflict_do_nothing())
for module, entries in MODULE_ALERT_TYPES.items():
    for entry in entries:
        severity = AlertSeverity.__table__
        severity_id = select(severity.c.id).where(severity.c.code == entry['default_severity'].upper()).scalar_subquery()
        emit(postgresql.insert(AlertType.__table__).values(
            id=uuid.uuid4(), module_id=module, name=entry['name'], code=entry['code'],
            description=entry['description'], severity_id=severity_id, is_active=True,
        ).on_conflict_do_nothing(index_elements=['code']))
print('GRANT SELECT, INSERT, UPDATE, DELETE ON alert_severities, alert_types TO c2_runtime_secure;')
print('COMMIT;')
