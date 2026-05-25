"""Re-export — TCP client lives in app.radar.multi_simulator_client."""
from app.radar.multi_simulator_client import (  # noqa: F401
    RADAR_NODES,
    start_multi_simulator_client,
    stop_multi_simulator_client,
    get_multi_client_status,
)
