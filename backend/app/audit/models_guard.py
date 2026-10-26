"""Append-only enforcement for the ORM: updating or deleting an AuditLog
instance raises. (Core statements bypass mapper events by design — the only
one in the app is the retention prune in ``writer.prune_old_entries``.)"""

from __future__ import annotations

from sqlalchemy import event

from app.models import AuditLog


class AuditLogImmutableError(RuntimeError):
    pass


def _refuse(mapper, connection, target):  # noqa: ARG001
    raise AuditLogImmutableError("audit_logs is append-only: rows cannot be updated or deleted")


def install() -> None:
    for name in ("before_update", "before_delete"):
        if not event.contains(AuditLog, name, _refuse):
            event.listen(AuditLog, name, _refuse)


install()
