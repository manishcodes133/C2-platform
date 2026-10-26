"""SQLAlchemy models for the Rule Engine module.

Importing this package registers every table on ``app.database.Base.metadata``
so Alembic autogenerate and the platform's bootstrap can see them.
"""

from .rule import Rule
from .rule_version import RuleVersion
from .rule_execution_log import RuleExecutionLog

__all__ = [
    "Rule",
    "RuleVersion",
    "RuleExecutionLog",
]
