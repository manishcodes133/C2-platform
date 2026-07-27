"""
DECODIO-RED FFT Developer Utilities

Provides debugging and logging summary helpers for FFT spectrum inspection.
"""

import logging
from typing import Any, Sequence

logger = logging.getLogger(__name__)


def print_fft_summary(
    header: dict[str, Any],
    spectrum: Sequence[float],
    frequency: Sequence[float],
    to_console: bool = False,
) -> None:
    """
    Format and log FFT summary inspection data.

    Args:
        header: Parsed FFT header metadata dictionary.
        spectrum: Array of dBm power values.
        frequency: Array of frequency axis values in Hz.
        to_console: If True, prints directly to stdout in addition to logging.
    """
    size = len(spectrum)
    summary_lines = [
        "",
        "=" * 70,
        "FFT SUMMARY",
        "=" * 70,
        f"FFT Size : {size}",
        "",
        "First 10 FFT Values",
    ]

    count = min(10, size)
    for i in range(count):
        freq_mhz = frequency[i] / 1e6 if i < len(frequency) else 0.0
        pwr_dbm = spectrum[i] if i < len(spectrum) else 0.0
        summary_lines.append(f"{i:4d} | {freq_mhz:10.6f} MHz | {pwr_dbm:8.2f}")

    formatted_text = "\n".join(summary_lines)

    logger.debug("%s", formatted_text)
    if to_console:
        print(formatted_text)
