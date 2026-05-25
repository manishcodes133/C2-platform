"""Seed script for jammer DB defaults: frequency bands, modes, health modules, demo targets."""

import asyncio
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
import os

from app.models.jammer.models import (
    JammerFrequencyBand,
    JammerMode,
    JammerSystemHealth,
    JammerRFTarget,
)

DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost/ew_jammer_db"
)

engine = create_async_engine(DATABASE_URL, echo=False)
AsyncSessionLocal = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

BANDS = [
    ("HF", 3, 30),
    ("VHF", 30, 300),
    ("UHF", 300, 3000),
    ("L-BAND", 1000, 2000),
    ("S-BAND", 2000, 4000),
    ("C-BAND", 4000, 8000),
    ("X-BAND", 8000, 12000),
    ("KU-BAND", 12000, 18000),
]

MODES = [
    ("WIDE_BAND", "Broad-spectrum energy saturation"),
    ("SMART_JAM", "Adaptive narrowband suppression"),
    ("DRFM", "Digital RF Memory replay"),
    ("PULSE_JAM", "Pulsed high-power interference"),
]

HEALTH_MODULES = [
    "RF Module",
    "DSP Processor",
    "Cooling System",
    "Antenna Array",
    "Memory Module",
    "Power Amplifier",
]

DEMO_TARGETS = [
    ("TGT-ALPHA", 2450.0, "UHF", "unknown", "-40dBm"),
    ("TGT-BRAVO", 5800.0, "C-BAND", "qpsk", "-55dBm"),
]


async def seed():
    async with AsyncSessionLocal() as session:
        # frequency bands
        for name, lo, hi in BANDS:
            exists = await session.execute(
                "SELECT 1 FROM jammer_frequency_bands WHERE band_name = :name",
                {"name": name},
            )
            if not exists.first():
                band = JammerFrequencyBand(
                    band_name=name, min_frequency_mhz=lo, max_frequency_mhz=hi
                )
                session.add(band)

        # modes
        for name, desc in MODES:
            exists = await session.execute(
                "SELECT 1 FROM jammer_modes WHERE mode_name = :name", {"name": name}
            )
            if not exists.first():
                m = JammerMode(mode_name=name, description=desc)
                session.add(m)

        # health modules
        for mod in HEALTH_MODULES:
            exists = await session.execute(
                "SELECT 1 FROM jammer_system_health WHERE module_name = :mod",
                {"mod": mod},
            )
            if not exists.first():
                h = JammerSystemHealth(module_name=mod, health_status="OK")
                session.add(h)

        # demo targets
        for name, freq, dtype, modulation, strength in DEMO_TARGETS:
            exists = await session.execute(
                "SELECT 1 FROM jammer_rf_targets WHERE target_name = :name",
                {"name": name},
            )
            if not exists.first():
                t = JammerRFTarget(
                    target_name=name,
                    frequency=freq,
                    device_type=dtype,
                    modulation=modulation,
                    signal_strength=float(strength.replace("dBm", "")),
                )
                session.add(t)

        await session.commit()


if __name__ == "__main__":
    asyncio.run(seed())
