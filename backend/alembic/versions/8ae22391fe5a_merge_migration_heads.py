"""merge migration heads

Revision ID: 8ae22391fe5a
Revises: 1eb5965a5759, d7e9f7c516c9
Create Date: 2026-05-13 12:10:59.042765

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8ae22391fe5a'
down_revision: Union[str, Sequence[str], None] = ('1eb5965a5759', 'd7e9f7c516c9')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
