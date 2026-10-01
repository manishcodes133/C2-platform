"""RuleExecutionLog — one row per rule evaluation against an incoming event.

Written by the Phase 2 evaluator; the model is defined now so the schema,
migration, and ``GET /api/rules/{id}/logs`` endpoint have something concrete
to read against.
"""

from __future__ import annotations

import uuid

from sqlalchemy import Boolean, Column, ForeignKey, Index, Integer, String, TIMESTAMP, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class RuleExecutionLog(Base):
    """Record of a single rule evaluation: matched/errored, path taken, actions run."""

    __tablename__ = "rule_engine_execution_logs"
    __table_args__ = (
        Index("ix_rule_engine_execution_logs_rule_id", "rule_id"),
        Index("ix_rule_engine_execution_logs_executed_at", "executed_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    rule_id = Column(
        UUID(as_uuid=True),
        ForeignKey("rule_engine_rules.id", ondelete="CASCADE"),
        nullable=False,
    )
    rule_version = Column(Integer, nullable=False)

    event_type = Column(String(128), nullable=False)
    event_ref = Column(String(255), nullable=True)

    matched = Column(Boolean, nullable=False, default=False)
    path_taken = Column(JSONB, nullable=False, default=list)
    actions_run = Column(JSONB, nullable=False, default=list)
    error = Column(Text, nullable=True)

    duration_ms = Column(Integer, nullable=True)

    executed_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    rule = relationship("Rule", back_populates="execution_logs")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<RuleExecutionLog(rule_id={self.rule_id}, matched={self.matched})>"
