"""Durable carrier-bound audio recordings (additive only)."""
from alembic import op
from sqlalchemy.schema import CreateTable, CreateIndex
from app.models import SignalAudioRecording

revision = "20261120_audio"
down_revision = "1a93cfd66e76"
branch_labels = None
depends_on = None


def upgrade():
    table = SignalAudioRecording.__table__
    op.execute(CreateTable(table, if_not_exists=True))
    for index in table.indexes:
        op.execute(CreateIndex(index, if_not_exists=True))

    op.execute("INSERT INTO permissions(resource,action,scope) VALUES ('signal_recordings','record','GLOBAL') ON CONFLICT(resource,action) DO NOTHING")
    op.execute("INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE UPPER(r.name) IN ('ADMIN','OPERATOR') AND p.resource='signal_recordings' AND p.action='record' ON CONFLICT DO NOTHING")

def downgrade():
    # Stored recordings are retained; removal requires an explicit retention decision.
    pass
