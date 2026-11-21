"""merge dual and intell-i

Revision ID: 9863d518c252
Revises: 20261120_audio, d7f2b9c31a84
Create Date: 2026-11-21 06:48:45.639365

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9863d518c252'
down_revision: Union[str, Sequence[str], None] = ('20261120_audio', 'd7f2b9c31a84')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
