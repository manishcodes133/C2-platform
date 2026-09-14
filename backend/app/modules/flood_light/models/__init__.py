"""
Flood Light module — SQLAlchemy models.

All models use the shared ``app.database.Base`` so they participate in the
single MetaData instance alongside the rest of the C2 platform.

Import this package in ``app/main.py`` to register tables with SQLAlchemy's
MetaData before Alembic or ``create_all`` is called.
"""

from .gateway import FloodLightGateway
from .light import FloodLight
from .group import FloodLightGroup
from .command import FloodLightCommand
from .fence_mapping import FenceZoneLightGroupMapping

__all__ = [
    "FloodLightGateway",
    "FloodLight",
    "FloodLightGroup",
    "FloodLightCommand",
    "FenceZoneLightGroupMapping",
]
