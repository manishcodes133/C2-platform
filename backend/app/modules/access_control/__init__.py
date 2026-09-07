"""
Access Control module
=====================
Door / zone / building access control for the C2 platform, backed by the
FaceChk AMS cloud (https://ams.facechk.com) for identity + punch events, and
by local Postgres tables for the physical inventory and door state that the
FaceChk public API does not expose.

Layering (mirrors ``modules.pids`` / ``modules.flood_light``):

    api.router  → services  → models          (SQLAlchemy async)
    api.router  → services  → client.facechk  (httpx → FaceChk AMS)
    services    → websocket.broadcaster       (fan-out to connected tabs)

Importing this package registers every table on ``app.database.Base``.
"""

from . import models  # noqa: F401  — register tables on Base.metadata

__all__ = ["models"]
