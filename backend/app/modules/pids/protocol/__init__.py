"""NMI protocol layer (framing, message-type constants, device catalog)."""

from .constants import (
    HEADER_MAGIC,
    HEADER_SIZE,
    MessageType,
    DEVICE_TYPES,
    DEVICE_CATALOG,
    DeviceInfo,
    device_family,
    device_display_name,
)

__all__ = [
    "HEADER_MAGIC",
    "HEADER_SIZE",
    "MessageType",
    "DEVICE_TYPES",
    "DEVICE_CATALOG",
    "DeviceInfo",
    "device_family",
    "device_display_name",
]
