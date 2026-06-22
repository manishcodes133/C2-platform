from typing import List, Dict


def list_receiver_locations() -> List[Dict]:
    """Return a list of DF receiver locations as plain dicts.

    For now this returns a static list. It can be extended to read from DB later.
    """
    return [
        {"id": "RX-001", "name": "ITANAGAR", "latitude": 27.0848, "longitude": 93.6050, "status": "ONLINE"},
        {"id": "RX-002", "name": "ALONG", "latitude": 28.0, "longitude": 95.0, "status": "ONLINE"},
        {"id": "RX-003", "name": "TEZU", "latitude": 27.9167, "longitude": 96.1667, "status": "OFFLINE"},
        {"id": "RX-004", "name": "WALONG", "latitude": 27.9, "longitude": 96.1833, "status": "ONLINE"},
        {"id": "RX-005", "name": "RONGLI", "latitude": 27.6, "longitude": 95.0, "status": "ONLINE"},
    ]
