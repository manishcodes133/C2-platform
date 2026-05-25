"""
Async CRUD services for Jammer models.
Requires an AsyncSession to be passed from the application.
"""

from typing import List, Optional
from sqlalchemy import select, insert
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.models.jammer.models import (
    JammerSystemStatus,
    JammerFrequencyBand,
    JammerWaveformData,
    JammerFFTSpectrum,
    JammerThreatTrack,
    JammerMode,
    JammerAlert,
)


async def get_system_status(session: AsyncSession) -> Optional[JammerSystemStatus]:
    q = (
        select(JammerSystemStatus)
        .order_by(JammerSystemStatus.created_at.desc())
        .limit(1)
    )
    res = await session.execute(q)
    return res.scalars().first()


async def list_frequency_bands(session: AsyncSession) -> List[JammerFrequencyBand]:
    q = select(JammerFrequencyBand).order_by(JammerFrequencyBand.band_name)
    res = await session.execute(q)
    return res.scalars().all()


async def insert_waveform_point(
    session: AsyncSession, payload: dict
) -> JammerWaveformData:
    stmt = insert(JammerWaveformData).values(**payload).returning(JammerWaveformData)
    res = await session.execute(stmt)
    await session.commit()
    return res.fetchone()


async def insert_fft_point(session: AsyncSession, payload: dict) -> JammerFFTSpectrum:
    stmt = insert(JammerFFTSpectrum).values(**payload).returning(JammerFFTSpectrum)
    res = await session.execute(stmt)
    await session.commit()
    return res.fetchone()


async def upsert_threat(
    session: AsyncSession, target_id: str, payload: dict
) -> JammerThreatTrack:
    # Simple upsert pattern: try update then insert
    q = select(JammerThreatTrack).where(JammerThreatTrack.target_id == target_id)
    r = await session.execute(q)
    existing = r.scalars().first()
    if existing:
        for k, v in payload.items():
            setattr(existing, k, v)
        await session.commit()
        return existing
    else:
        new = JammerThreatTrack(**{"target_id": target_id, **payload})
        session.add(new)
        await session.commit()
        return new


async def list_recent_threats(
    session: AsyncSession, limit: int = 50
) -> List[JammerThreatTrack]:
    q = (
        select(JammerThreatTrack)
        .order_by(JammerThreatTrack.detected_at.desc())
        .limit(limit)
    )
    res = await session.execute(q)
    return res.scalars().all()
