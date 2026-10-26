"""RuleVersion — an immutable snapshot of a rule's graph for rollback."""

from __future__ import annotations

import uuid

from sqlalchemy import Column, ForeignKey, Integer, TIMESTAMP, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class RuleVersion(Base):
    """Snapshot of ``Rule.graph`` taken on every save, for version history / restore."""

    __tablename__ = "rule_engine_rule_versions"
    __table_args__ = (
        UniqueConstraint("rule_id", "version", name="uq_rule_engine_rule_versions_rule_version"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    rule_id = Column(
        UUID(as_uuid=True),
        ForeignKey("rule_engine_rules.id", ondelete="CASCADE"),
        nullable=False,
    )
    version = Column(Integer, nullable=False)
    graph = Column(JSONB, nullable=False)

    changed_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    changed_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    rule = relationship("Rule", back_populates="versions")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<RuleVersion(rule_id={self.rule_id}, version={self.version})>"
