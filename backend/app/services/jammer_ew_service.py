"""
jammer_ew_service.py
====================
Business logic for the Jammer EW Control System.
Handles DB seeding, CRUD, and action commands.
"""

import logging
import random
import math
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models_jammer import (
    JammerSystemStatus,
    JammerFrequencyBand,
    JammerMode,
    JammerSignalMetrics,
    JammerConfiguration,
    JammerSystemHealth,
    JammerLog,
)

logger = logging.getLogger(__name__)

# ── Seed data ──────────────────────────────────────────────────────────────────

DEFAULT_BANDS = [
    ("HF",      3.0,     30.0,    75.0, True),
    ("VHF",     30.0,    300.0,   65.0, True),
    ("UHF",     300.0,   3000.0,  80.0, True),
    ("L-Band",  1000.0,  2000.0,  70.0, True),
    ("S-Band",  2000.0,  4000.0,  85.0, True),
    ("C-Band",  4000.0,  8000.0,  90.0, True),
    ("X-Band",  8000.0,  12000.0, 95.0, True),
    ("Ku-Band", 12000.0, 18000.0, 60.0, True),
]

DEFAULT_MODES = [
    ("Wide Band Jamming", "Broadband noise jamming across full spectrum. Maximum coverage, high power.", False),
    ("Smart Jam",         "Adaptive jamming targeting specific threat frequencies. Efficient power use.", True),
    ("DRFM",              "Digital Radio Frequency Memory — coherent repeater jamming for radar deception.", False),
    ("Pulse Jam",         "High-power pulsed jamming synchronized to threat radar PRF.", False),
]

DEFAULT_HEALTH_MODULES = [
    "RF Module", "Power Amplifier", "Cooling System",
    "Antenna Array", "DSP Processor", "Memory Module",
]


async def seed_jammer_ew_defaults(db: AsyncSession) -> None:
    """
    Idempotent seed — creates tables if missing, then inserts defaults.
    Safe to call on every startup.
    """
    # Ensure tables exist (handles missing Alembic migration gracefully)
    try:
        from app.database import engine, Base
        async with engine.begin() as conn:
            await conn.run_sync(
                lambda sync_conn: Base.metadata.create_all(
                    sync_conn,
                    tables=[
                        JammerSystemStatus.__table__,
                        JammerFrequencyBand.__table__,
                        JammerMode.__table__,
                        JammerSignalMetrics.__table__,
                        JammerConfiguration.__table__,
                        JammerSystemHealth.__table__,
                        JammerLog.__table__,
                    ],
                    checkfirst=True,
                )
            )
        logger.info("[jammer_ew] Tables verified/created.")
    except Exception as exc:
        logger.warning("[jammer_ew] Table creation skipped: %s", exc)

    try:
        # Status
        r = await db.execute(select(JammerSystemStatus).limit(1))
        if r.scalar_one_or_none() is None:
            db.add(JammerSystemStatus(
                system_status="OPERATIONAL",
                jammer_status="ACTIVE",
                power_output=78.0,
                system_temp=42.5,
                uptime_seconds=0,
                gps_status="LOCKED",
                data_link_status="ONLINE",
            ))

        # Frequency bands
        r = await db.execute(select(JammerFrequencyBand).limit(1))
        if r.scalar_one_or_none() is None:
            for name, lo, hi, pwr, enabled in DEFAULT_BANDS:
                db.add(JammerFrequencyBand(
                    band_name=name, min_frequency=lo, max_frequency=hi,
                    power_percentage=pwr, is_enabled=enabled,
                ))

        # Modes
        r = await db.execute(select(JammerMode).limit(1))
        if r.scalar_one_or_none() is None:
            for name, desc, active in DEFAULT_MODES:
                db.add(JammerMode(mode_name=name, description=desc, is_active=active))

        # Configuration
        r = await db.execute(select(JammerConfiguration).limit(1))
        if r.scalar_one_or_none() is None:
            db.add(JammerConfiguration())

        # System health
        r = await db.execute(select(JammerSystemHealth).limit(1))
        if r.scalar_one_or_none() is None:
            for mod in DEFAULT_HEALTH_MODULES:
                db.add(JammerSystemHealth(module_name=mod, health_status="OK",
                                          temperature=40.0 + random.uniform(0, 15),
                                          voltage=12.0 + random.uniform(-0.5, 0.5)))

        await db.commit()
        logger.info("[jammer_ew] Default data seeded successfully.")
    except Exception as exc:
        await db.rollback()
        logger.warning("[jammer_ew] Seed failed (non-fatal): %s", exc)


# ── Read helpers ───────────────────────────────────────────────────────────────

async def get_system_status(db: AsyncSession) -> dict:
    r = await db.execute(select(JammerSystemStatus).limit(1))
    row = r.scalar_one_or_none()
    if row is None:
        return {}
    return {
        "id": row.id, "system_status": row.system_status,
        "jammer_status": row.jammer_status, "power_output": row.power_output,
        "system_temp": row.system_temp, "uptime_seconds": row.uptime_seconds,
        "gps_status": row.gps_status, "data_link_status": row.data_link_status,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


async def get_frequency_bands(db: AsyncSession) -> list[dict]:
    r = await db.execute(select(JammerFrequencyBand).order_by(JammerFrequencyBand.id))
    rows = r.scalars().all()
    return [
        {
            "id": b.id, "band_name": b.band_name,
            "min_frequency": b.min_frequency, "max_frequency": b.max_frequency,
            "power_percentage": b.power_percentage, "is_enabled": b.is_enabled,
            "updated_at": b.updated_at.isoformat() if b.updated_at else None,
        }
        for b in rows
    ]


async def get_modes(db: AsyncSession) -> list[dict]:
    r = await db.execute(select(JammerMode).order_by(JammerMode.id))
    rows = r.scalars().all()
    return [
        {
            "id": m.id, "mode_name": m.mode_name,
            "description": m.description, "is_active": m.is_active,
            "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        }
        for m in rows
    ]


async def get_configuration(db: AsyncSession) -> dict:
    r = await db.execute(select(JammerConfiguration).limit(1))
    row = r.scalar_one_or_none()
    if row is None:
        return {}
    return {
        "id": row.id, "frequency_hopping": row.frequency_hopping,
        "hop_rate": row.hop_rate, "dwell_time": row.dwell_time,
        "amplitude": row.amplitude, "modulation": row.modulation,
        "polarization": row.polarization,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


async def get_system_health(db: AsyncSession) -> list[dict]:
    r = await db.execute(select(JammerSystemHealth).order_by(JammerSystemHealth.id))
    rows = r.scalars().all()
    return [
        {
            "id": h.id, "module_name": h.module_name,
            "health_status": h.health_status,
            "temperature": h.temperature, "voltage": h.voltage,
            "updated_at": h.updated_at.isoformat() if h.updated_at else None,
        }
        for h in rows
    ]


async def get_latest_metrics(db: AsyncSession) -> dict:
    r = await db.execute(
        select(JammerSignalMetrics).order_by(JammerSignalMetrics.id.desc()).limit(1)
    )
    row = r.scalar_one_or_none()
    if row is None:
        return {"total_interference": -85.0, "noise_floor": -110.0,
                "snr_degradation": 25.0, "threat_suppression": 87.0}
    return {
        "id": row.id,
        "total_interference": row.total_interference,
        "noise_floor": row.noise_floor,
        "snr_degradation": row.snr_degradation,
        "threat_suppression": row.threat_suppression,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


# ── Write helpers ──────────────────────────────────────────────────────────────

async def toggle_mode(db: AsyncSession, mode_id: int, is_active: bool) -> dict:
    r = await db.execute(select(JammerMode).where(JammerMode.id == mode_id))
    row = r.scalar_one_or_none()
    if row is None:
        raise ValueError(f"Mode {mode_id} not found")
    row.is_active = is_active
    await db.commit()
    await db.refresh(row)
    await _log(db, "MODE_CHANGE", f"Mode '{row.mode_name}' set to {'ACTIVE' if is_active else 'INACTIVE'}", "INFO")
    return {"id": row.id, "mode_name": row.mode_name, "is_active": row.is_active}


async def update_frequency_band(db: AsyncSession, band_id: int, power_percentage: float, is_enabled: bool) -> dict:
    r = await db.execute(select(JammerFrequencyBand).where(JammerFrequencyBand.id == band_id))
    row = r.scalar_one_or_none()
    if row is None:
        raise ValueError(f"Band {band_id} not found")
    row.power_percentage = max(0.0, min(100.0, power_percentage))
    row.is_enabled = is_enabled
    await db.commit()
    await db.refresh(row)
    await _log(db, "BAND_UPDATE", f"Band '{row.band_name}' power={row.power_percentage}% enabled={row.is_enabled}", "INFO")
    return {"id": row.id, "band_name": row.band_name,
            "power_percentage": row.power_percentage, "is_enabled": row.is_enabled}


async def update_configuration(db: AsyncSession, payload: dict) -> dict:
    r = await db.execute(select(JammerConfiguration).limit(1))
    row = r.scalar_one_or_none()
    if row is None:
        row = JammerConfiguration()
        db.add(row)
    for key, val in payload.items():
        if hasattr(row, key):
            setattr(row, key, val)
    await db.commit()
    await db.refresh(row)
    await _log(db, "CONFIG_UPDATE", "Jammer configuration updated", "INFO")
    return await get_configuration(db)


async def action_full_power(db: AsyncSession) -> dict:
    r = await db.execute(select(JammerSystemStatus).limit(1))
    row = r.scalar_one_or_none()
    if row:
        row.power_output = 100.0
        row.jammer_status = "ACTIVE"
        await db.commit()
    # Enable all bands at full power
    bands = await db.execute(select(JammerFrequencyBand))
    for b in bands.scalars().all():
        b.power_percentage = 100.0
        b.is_enabled = True
    await db.commit()
    await _log(db, "ACTION", "FULL POWER activated — all bands at 100%", "WARNING")
    return {"action": "full_power", "status": "executed"}


async def action_silent_mode(db: AsyncSession) -> dict:
    r = await db.execute(select(JammerSystemStatus).limit(1))
    row = r.scalar_one_or_none()
    if row:
        row.power_output = 0.0
        row.jammer_status = "SILENT"
        await db.commit()
    bands = await db.execute(select(JammerFrequencyBand))
    for b in bands.scalars().all():
        b.is_enabled = False
    await db.commit()
    await _log(db, "ACTION", "SILENT MODE activated — all emissions suppressed", "WARNING")
    return {"action": "silent_mode", "status": "executed"}


async def action_emergency_stop(db: AsyncSession) -> dict:
    r = await db.execute(select(JammerSystemStatus).limit(1))
    row = r.scalar_one_or_none()
    if row:
        row.power_output = 0.0
        row.jammer_status = "EMERGENCY_STOP"
        row.system_status = "HALTED"
        await db.commit()
    await _log(db, "EMERGENCY", "EMERGENCY STOP executed — system halted", "CRITICAL")
    return {"action": "emergency_stop", "status": "executed"}


async def action_default_config(db: AsyncSession) -> dict:
    # Reset bands
    bands = await db.execute(select(JammerFrequencyBand))
    defaults = {d[0]: d for d in DEFAULT_BANDS}
    for b in bands.scalars().all():
        if b.band_name in defaults:
            _, lo, hi, pwr, enabled = defaults[b.band_name]
            b.power_percentage = pwr
            b.is_enabled = enabled
    # Reset status
    r = await db.execute(select(JammerSystemStatus).limit(1))
    row = r.scalar_one_or_none()
    if row:
        row.system_status = "OPERATIONAL"
        row.jammer_status = "ACTIVE"
        row.power_output = 68.0
    await db.commit()
    await _log(db, "ACTION", "Default configuration restored", "INFO")
    return {"action": "default_config", "status": "executed"}


# ── Internal log helper ────────────────────────────────────────────────────────

async def _log(db: AsyncSession, event_type: str, message: str, severity: str = "INFO") -> None:
    try:
        db.add(JammerLog(event_type=event_type, message=message, severity=severity))
        await db.commit()
    except Exception:
        pass  # logging must never crash the caller


# ── Simulation engine (for WebSocket live stream) ─────────────────────────────

_sim_tick = 0
_sim_uptime = 0


def generate_live_telemetry() -> dict:
    """
    Realistic EW simulation — called every 500ms from the WebSocket loop.
    Returns a full telemetry snapshot with waveform, spectrum, radar, metrics.
    """
    global _sim_tick, _sim_uptime
    _sim_tick += 1
    _sim_uptime += 1

    t = _sim_tick * 0.5  # seconds elapsed

    # ── Waveform (64 samples, simulated RF interference) ──────────────────────
    waveform = []
    for i in range(64):
        phase = (i / 64) * 2 * math.pi
        base = math.sin(phase * 3 + t * 0.8) * 0.6
        noise = random.gauss(0, 0.15)
        spike = 0.4 * math.sin(phase * 7 + t * 2.1) if random.random() > 0.7 else 0
        waveform.append(round(base + noise + spike, 4))

    # ── Spectrum (128 bins, FFT-like power distribution) ──────────────────────
    spectrum = []
    for i in range(128):
        freq_norm = i / 128
        # Multiple signal peaks at different frequencies
        peak1 = 0.8 * math.exp(-((freq_norm - 0.15) ** 2) / 0.002)
        peak2 = 0.6 * math.exp(-((freq_norm - 0.42) ** 2) / 0.003)
        peak3 = 0.9 * math.exp(-((freq_norm - 0.71) ** 2) / 0.001)
        noise_floor = random.uniform(-0.05, 0.05)
        # Animate peaks over time
        animated = (peak1 * abs(math.sin(t * 0.3 + 0.5)) +
                    peak2 * abs(math.sin(t * 0.7 + 1.2)) +
                    peak3 * abs(math.sin(t * 0.5 + 2.1)) +
                    noise_floor)
        spectrum.append(round(max(0, min(1, animated)), 4))

    # ── Radar threats (0-4 blips) ─────────────────────────────────────────────
    num_threats = random.randint(0, 3)
    threats = []
    for i in range(num_threats):
        angle = (t * 15 + i * 120 + random.uniform(-10, 10)) % 360
        dist = random.uniform(0.2, 0.9)
        threats.append({
            "id": f"TGT-{i+1:03d}",
            "angle": round(angle, 1),
            "distance": round(dist, 3),
            "threat_level": random.choice(["LOW", "MEDIUM", "HIGH"]),
        })

    # ── Power fluctuation ─────────────────────────────────────────────────────
    base_power = 68.0
    power = base_power + math.sin(t * 0.2) * 8 + random.gauss(0, 1.5)
    power = round(max(0, min(100, power)), 1)

    # ── Temperature drift ─────────────────────────────────────────────────────
    temp = 42.5 + math.sin(t * 0.05) * 3 + random.gauss(0, 0.3)
    temp = round(max(30, min(85, temp)), 1)

    # ── Signal metrics ────────────────────────────────────────────────────────
    interference = -85 + math.sin(t * 0.3) * 12 + random.gauss(0, 2)
    noise_floor = -110 + random.gauss(0, 1)
    snr_deg = abs(interference - noise_floor) * 0.4 + random.gauss(0, 1)
    suppression = 85 + math.sin(t * 0.1) * 10 + random.gauss(0, 1.5)

    # ── Radar sweep angle ─────────────────────────────────────────────────────
    sweep_angle = (t * 45) % 360  # 45 deg/sec = ~8s full rotation

    return {
        "tick": _sim_tick,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "waveform": waveform,
        "spectrum": spectrum,
        "threats": threats,
        "sweep_angle": round(sweep_angle, 1),
        "power_output": power,
        "system_temp": temp,
        "uptime_seconds": _sim_uptime,
        "metrics": {
            "total_interference": round(interference, 2),
            "noise_floor": round(noise_floor, 2),
            "snr_degradation": round(snr_deg, 2),
            "threat_suppression": round(min(100, max(0, suppression)), 2),
        },
    }
