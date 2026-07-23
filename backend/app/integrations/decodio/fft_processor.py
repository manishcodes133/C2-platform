"""
DECODIO-RED FFT Signal Processor

Provides NumPy vectorized functions for converting raw decoded bytes to int8 arrays,
applying OEM dBm scaling, and constructing linear frequency axes.
"""

import numpy as np


def bytes_to_fft(decoded_bytes: bytes) -> np.ndarray:
    """
    Convert raw decoded bytes into signed 8-bit float32 NumPy array.
    """
    if not decoded_bytes:
        return np.array([], dtype=np.float32)
    fft = np.frombuffer(decoded_bytes, dtype=np.int8)
    return fft.astype(np.float32)


def scale_fft(fft: np.ndarray, mean: float, value_range: float) -> np.ndarray:
    """
    Scale raw int8 spectrum array using OEM scaling formula:
    spectrum = fft * (value_range / 200.0) + mean
    """
    if fft.size == 0:
        return np.array([], dtype=np.float32)
    spectrum = fft.copy()
    spectrum *= (value_range / 200.0)
    spectrum += mean
    return spectrum


def build_frequency_axis(center_hz: float, bandwidth_hz: float, fft_size: int) -> np.ndarray:
    """
    Generate linear frequency axis across bandwidth centered at center_hz.
    """
    if fft_size <= 0:
        return np.array([], dtype=np.float64)
    if fft_size == 1:
        return np.array([center_hz], dtype=np.float64)

    start = center_hz - bandwidth_hz / 2.0
    stop = center_hz + bandwidth_hz / 2.0
    return np.linspace(start, stop, fft_size, endpoint=False)
