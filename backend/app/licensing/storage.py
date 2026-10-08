"""Register SQL-managed license tables so Alembic does not treat them as obsolete.

Triggers/counter initialization still require the explicit SQL migration.
"""
from sqlalchemy import Table, Column, Integer, BigInteger, Text, DateTime, CheckConstraint, text
from sqlalchemy.dialects.postgresql import UUID


def register_tables(metadata):
    Table('installation_license', metadata,
          Column('id', Integer, primary_key=True, autoincrement=False), CheckConstraint('id = 1'),
          Column('token', Text, nullable=False), Column('sequence', Integer, nullable=False),
          Column('max_assets', Integer, nullable=False), CheckConstraint('max_assets >= 0'),
          Column('max_users', Integer, nullable=False), CheckConstraint('max_users >= 0'),
          Column('starts_at', DateTime(timezone=True), nullable=False),
          Column('expires_at', DateTime(timezone=True), nullable=False),
          Column('imported_by', UUID(as_uuid=True), nullable=False),
          Column('imported_at', DateTime(timezone=True), nullable=False, server_default=text('clock_timestamp()')))
    Table('installation_license_history', metadata,
          Column('sequence', Integer, primary_key=True, autoincrement=False),
          Column('license_id', UUID(as_uuid=True), nullable=False, unique=True),
          Column('activated_at', DateTime(timezone=True), server_default=text('clock_timestamp()')),
          Column('token_sha256', Text, nullable=False),
          Column('imported_by', UUID(as_uuid=True), nullable=False),
          Column('imported_at', DateTime(timezone=True), nullable=False, server_default=text('clock_timestamp()')))
    Table('installation_license_usage', metadata,
          Column('resource', Text, primary_key=True), CheckConstraint("resource IN ('assets', 'users')"),
          Column('used', BigInteger, nullable=False), CheckConstraint('used >= 0'))

    Table('installation_license_pending', metadata,
          Column('id', Integer, primary_key=True, autoincrement=False), CheckConstraint('id=1'),
          Column('token', Text, nullable=False), Column('sequence', Integer, nullable=False, unique=True),
          Column('imported_by', UUID(as_uuid=True), nullable=False),
          Column('staged_at', DateTime(timezone=True), nullable=False, server_default=text('clock_timestamp()')),
          Column('activation_error', Text))
    Table('installation_license_state', metadata,
          Column('id', Integer, primary_key=True, autoincrement=False), CheckConstraint('id=1'),
          Column('customer_id', Text, nullable=False), Column('machine_id', Text, nullable=False),
          Column('last_observed_at', DateTime(timezone=True), nullable=False))
    Table('installation_license_revocations', metadata,
          Column('license_id', UUID(as_uuid=True), primary_key=True), Column('token', Text, nullable=False),
          Column('imported_by', UUID(as_uuid=True), nullable=False),
          Column('imported_at', DateTime(timezone=True), nullable=False, server_default=text('clock_timestamp()')))
