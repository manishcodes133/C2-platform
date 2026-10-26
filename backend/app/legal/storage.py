"""Keep the explicit SQL migration visible to Alembic metadata comparisons."""
from sqlalchemy import Table, Column, String, CHAR, Text, DateTime
from sqlalchemy.dialects.postgresql import UUID


def register_tables(metadata):
    Table('software_agreement_acceptance', metadata,
          Column('user_id', UUID(as_uuid=True), primary_key=True),
          Column('agreement_version', String(50), primary_key=True),
          Column('content_sha256', CHAR(64), primary_key=True),
          Column('accepted_at', DateTime(timezone=True), nullable=False),
          Column('receipt_hmac', CHAR(64), nullable=False),
          Column('agreement_document', Text, nullable=False))
