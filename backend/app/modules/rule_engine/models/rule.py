"""Rule model — the persisted trigger/condition/action graph.

``graph`` is the React Flow ``{nodes, edges}`` document exactly as saved by
the builder UI; the engine (Phase 2) walks it directly rather than compiling
it into another representation. ``trigger_event`` is denormalised from the
graph's single trigger node so the evaluator can select candidate rules with
a plain indexed lookup instead of scanning every rule's JSONB on every event.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Rule(Base):
    """A single automation rule: trigger -> condition(s) -> action(s)."""

    __tablename__ = "rule_engine_rules"
    __table_args__ = (
        Index("ix_rule_engine_rules_trigger_event", "trigger_event"),
        Index("ix_rule_engine_rules_enabled", "enabled"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)

    enabled = Column(Boolean, nullable=False, default=False)

    # Denormalised from the trigger node, kept in sync by the service on save.
    trigger_event = Column(String(128), nullable=False)

    graph = Column(JSONB, nullable=False)

    priority = Column(Integer, nullable=False, default=100)
    cooldown_seconds = Column(Integer, nullable=False, default=0)

    version = Column(Integer, nullable=False, default=1)

    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    updated_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    versions = relationship(
        "RuleVersion",
        back_populates="rule",
        cascade="all, delete-orphan",
        order_by="RuleVersion.version.desc()",
    )
    execution_logs = relationship(
        "RuleExecutionLog",
        back_populates="rule",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Rule(name={self.name!r}, trigger_event={self.trigger_event!r}, enabled={self.enabled})>"
