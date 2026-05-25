"""WebSocket stream stubs for Jammer realtime feeds.
Integrate these generators with your telemetry pipeline and Redis pub/sub.
"""

import asyncio
import json
from typing import AsyncIterator


async def waveform_stream_generator() -> AsyncIterator[dict]:
    """Yield waveform points periodically for WebSocket clients."""
    t = 0.0
    while True:
        # Placeholder synthetic point
        yield {"timestamp": t, "frequency_mhz": 2400 + (t % 100), "amplitude": 0.5}
        t += 0.05
        await asyncio.sleep(0.02)


async def fft_stream_generator() -> AsyncIterator[dict]:
    t = 0.0
    while True:
        yield {
            "timestamp": t,
            "frequency_mhz": 2400 + (t % 200),
            "power_dbm": -60 + (t % 10),
        }
        t += 0.05
        await asyncio.sleep(0.02)


async def threat_stream_generator() -> AsyncIterator[dict]:
    t = 0.0
    while True:
        yield {
            "timestamp": t,
            "target_id": f"TGT-{int(t)%100}",
            "azimuth": (t * 10) % 360,
            "distance_km": 5 + (t % 3),
        }
        t += 0.1
        await asyncio.sleep(0.05)


async def metrics_stream_generator() -> AsyncIterator[dict]:
    t = 0.0
    while True:
        yield {"timestamp": t, "total_interference": 0.3 + (t % 0.1)}
        t += 0.5
        await asyncio.sleep(0.5)
