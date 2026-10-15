"""Audit Log: who did what, when, from where.

Domain code uses::

    from app import audit
    audit.log("rule.update", "rule", rule_id, {"changes": {...}})
    audit.log_system("alert.create", "alert", alert_id, {...})
    audit.log_auth("auth.login", user_id=..., username=..., role=...)

See ``middleware`` (automatic capture), ``writer`` (bounded async queue) and
``router`` (admin API). Importing this package installs the append-only ORM
guard.
"""

from .recorder import in_request, log, log_auth, log_system, suppress  # noqa: F401
from . import models_guard  # noqa: F401  — installs the append-only listeners
