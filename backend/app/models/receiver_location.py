"""
Minimal receiver location model file.
This project doesn't require a DB-backed model for this endpoint; keep a simple placeholder
to satisfy the requested file structure.
"""

from dataclasses import dataclass


@dataclass
class ReceiverLocation:
    id: str
    name: str
    latitude: float
    longitude: float
    status: str
