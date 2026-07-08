"""
Signal Intelligence Router
Endpoints:
  GET  /signal/detected   — list detected devices (optionally from DB, falls back to empty)
  GET  /signal/targets    — list intercepted targets
  POST /signal/intercept  — mark a device as intercepted / release intercept
  
  POST /signal/analyzer   — create new signal analyzer record
  GET  /signal/analyzer   — list signal analyzer records (with pagination)
  GET  /signal/analyzer/{id}  — get specific signal analyzer record
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db_sync, get_db
from app.deps import require_permission
from app.models import SignalLog, SignalAnalyzer
from app.schemas import (
    SignalAnalyzerResponse,
    ReceiverCreate,
    ReceiverUpdate,
    ReceiverRead,
    SignalIncidentCreate,
    SignalIncidentUpdate,
    SignalIncidentRead,
    SignalStatisticsCreate,
    SignalStatisticsRead,
)
from app.services import signal_analyzer_service

router = APIRouter(prefix="/signal", tags=["signal"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class SignalLogRead(BaseModel):
    id: str
    imsi: str
    imei: str | None
    msisdn: str | None
    operator: str | None
    network: str | None
    band: str | None
    latitude: float
    longitude: float
    signal_dbm: float | None
    signal_strength: str
    status: str
    is_intercepted: bool
    is_fake: bool
    detected_at: datetime

    class Config:
        from_attributes = True


class InterceptRequest(BaseModel):
    imsi: str
    intercept: bool = True          # True = start intercept, False = release


class SignalIngestRequest(BaseModel):
    imsi: str
    imei: str | None = None
    msisdn: str | None = None
    operator: str | None = None
    network: str | None = None
    band: str | None = None
    latitude: float
    longitude: float
    signal_dbm: float | None = None
    signal_strength: str = "Medium"
    status: str = "Active"
    is_fake: bool = False


class SignalAnalyzerCreate(BaseModel):
    source_id: str
    timestamp: datetime
    frequency_hz: int
    center_frequency_hz: int | None = None
    bandwidth_hz: float | None = None
    power_dbm: float | None = None
    snr_db: float | None = None
    modulation: str = "UNKNOWN"
    classification: str | None = None
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    doa_deg: float | None = Field(default=None, ge=0, lt=360)
    sample_count: int | None = None
    device_type: str | None = None


class SignalAnalyzerUpdate(BaseModel):
    classification: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    doa_deg: float | None = Field(default=None, ge=0, lt=360)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/detected", response_model=list[SignalLogRead])
def get_detected(
    limit: int = Query(200, ge=1, le=1000),
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("telecom", "read")),
):
    """Return recently detected devices, newest first."""
    rows = (
        db.query(SignalLog)
        .order_by(SignalLog.detected_at.desc())
        .limit(limit)
        .all()
    )
    return rows


@router.get("/targets", response_model=list[SignalLogRead])
def get_targets(
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("telecom", "read")),
):
    """Return all currently intercepted targets."""
    rows = (
        db.query(SignalLog)
        .filter(SignalLog.is_intercepted == True)
        .order_by(SignalLog.detected_at.desc())
        .all()
    )
    return rows


@router.post("/intercept")
def intercept_device(
    payload: InterceptRequest,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("telecom", "write")),
):
    """Toggle intercept status for a device identified by IMSI."""
    row = db.query(SignalLog).filter(SignalLog.imsi == payload.imsi).first()
    if not row:
        return {"ok": False, "detail": "Device not found"}
    row.is_intercepted = payload.intercept
    db.commit()
    return {"ok": True, "imsi": payload.imsi, "intercepted": payload.intercept}


@router.post("/ingest", status_code=201)
def ingest_signal(
    payload: SignalIngestRequest,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("telecom", "write")),
):
    """Ingest a single signal detection event (used by scanner / simulator)."""
    existing = db.query(SignalLog).filter(SignalLog.imsi == payload.imsi).first()
    if existing:
        # Update location + status
        existing.latitude = payload.latitude
        existing.longitude = payload.longitude
        existing.signal_dbm = payload.signal_dbm
        existing.signal_strength = payload.signal_strength
        existing.status = payload.status
        existing.updated_at = datetime.now(timezone.utc)
    else:
        row = SignalLog(
            id=uuid.uuid4(),
            imsi=payload.imsi,
            imei=payload.imei,
            msisdn=payload.msisdn,
            operator=payload.operator,
            network=payload.network,
            band=payload.band,
            latitude=payload.latitude,
            longitude=payload.longitude,
            signal_dbm=payload.signal_dbm,
            signal_strength=payload.signal_strength,
            status=payload.status,
            is_fake=payload.is_fake,
        )
        db.add(row)
    db.commit()
    return {"ok": True}


# ── Signal Analyzer Endpoints ──────────────────────────────────────────────────

@router.post("/analyzer", response_model=SignalAnalyzerResponse, status_code=201)
def create_signal_analyzer(
    payload: SignalAnalyzerCreate,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Create a new signal analyzer record."""
    record = SignalAnalyzer(
        source_id=payload.source_id,
        timestamp=payload.timestamp,
        frequency_hz=payload.frequency_hz,
        center_frequency_hz=payload.center_frequency_hz,
        bandwidth_hz=payload.bandwidth_hz,
        power_dbm=payload.power_dbm,
        snr_db=payload.snr_db,
        modulation=payload.modulation,
        classification=payload.classification,
        confidence=payload.confidence,
        latitude=payload.latitude,
        longitude=payload.longitude,
        doa_deg=payload.doa_deg,
        sample_count=payload.sample_count,
        device_type=payload.device_type,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/analyzer", response_model=list[SignalAnalyzerResponse])
def list_signal_analyzers(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    source_id: str | None = Query(None),
    freq_min_hz: int | None = Query(None, gt=0),
    freq_max_hz: int | None = Query(None, gt=0),
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """
    List signal analyzer records with optional filtering.
    
    Parameters:
    - skip: pagination offset
    - limit: results per page
    - source_id: filter by source_id
    - freq_min_hz: filter minimum frequency
    - freq_max_hz: filter maximum frequency
    """
    query = db.query(SignalAnalyzer).order_by(SignalAnalyzer.timestamp.desc())
    
    if source_id:
        query = query.filter(SignalAnalyzer.source_id == source_id)
    if freq_min_hz:
        query = query.filter(SignalAnalyzer.frequency_hz >= freq_min_hz)
    if freq_max_hz:
        query = query.filter(SignalAnalyzer.frequency_hz <= freq_max_hz)
    
    records = query.offset(skip).limit(limit).all()
    return records


@router.get("/analyzer/{signal_id}", response_model=SignalAnalyzerResponse)
def get_signal_analyzer(
    signal_id: int,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Get a specific signal analyzer record by ID."""
    record = db.query(SignalAnalyzer).filter(SignalAnalyzer.id == signal_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Signal record not found")
    return record


@router.patch("/analyzer/{signal_id}", response_model=SignalAnalyzerResponse)
def update_signal_analyzer(
    signal_id: int,
    payload: SignalAnalyzerUpdate,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Update a signal analyzer record."""
    record = db.query(SignalAnalyzer).filter(SignalAnalyzer.id == signal_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Signal record not found")
    
    if payload.classification is not None:
        record.classification = payload.classification
    if payload.confidence is not None:
        record.confidence = payload.confidence
    if payload.latitude is not None:
        record.latitude = payload.latitude
    if payload.longitude is not None:
        record.longitude = payload.longitude
    if payload.doa_deg is not None:
        record.doa_deg = payload.doa_deg
    
    db.commit()
    db.refresh(record)
    return record


@router.delete("/analyzer/{signal_id}")
def delete_signal_analyzer(
    signal_id: int,
    db: Session = Depends(get_db_sync),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Delete a signal analyzer record."""
    record = db.query(SignalAnalyzer).filter(SignalAnalyzer.id == signal_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Signal record not found")
    
    db.delete(record)
    db.commit()
    return {"ok": True, "id": signal_id}


# ── Receivers CRUD Routes ─────────────────────────────────────────────────────

@router.post("/receivers", response_model=ReceiverRead, status_code=201)
async def create_new_receiver(
    payload: ReceiverCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Create a new receiver station."""
    try:
        return await signal_analyzer_service.create_receiver(db, payload.model_dump())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to create receiver: {exc}")


@router.get("/receivers", response_model=list[ReceiverRead])
async def list_all_receivers(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve all receiver stations."""
    try:
        return await signal_analyzer_service.list_receivers(db)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to list receivers: {exc}")


@router.get("/receivers/{receiver_id}", response_model=ReceiverRead)
async def get_single_receiver(
    receiver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Get details of a specific receiver station."""
    rec = await signal_analyzer_service.get_receiver(db, receiver_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return rec


@router.patch("/receivers/{receiver_id}", response_model=ReceiverRead)
async def update_single_receiver(
    receiver_id: uuid.UUID,
    payload: ReceiverUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Update metadata or status of a specific receiver."""
    rec = await signal_analyzer_service.update_receiver(db, receiver_id, payload.model_dump(exclude_unset=True))
    if not rec:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return rec


@router.delete("/receivers/{receiver_id}")
async def delete_single_receiver(
    receiver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Delete a receiver station."""
    success = await signal_analyzer_service.delete_receiver(db, receiver_id)
    if not success:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return {"ok": True, "id": receiver_id}


# ── Signal Incidents CRUD Routes ──────────────────────────────────────────────

@router.post("/incidents", response_model=SignalIncidentRead, status_code=201)
async def create_new_incident(
    payload: SignalIncidentCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Create a new signal security incident."""
    try:
        return await signal_analyzer_service.create_incident(db, payload.model_dump())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to log incident: {exc}")


@router.get("/incidents", response_model=list[SignalIncidentRead])
async def list_all_incidents(
    limit: int = Query(100, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """List logged signal security incidents."""
    try:
        return await signal_analyzer_service.list_incidents(db, limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch incidents: {exc}")


@router.get("/incidents/{incident_id}", response_model=SignalIncidentRead)
async def get_single_incident(
    incident_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Get details of a specific incident."""
    incident = await signal_analyzer_service.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.patch("/incidents/{incident_id}", response_model=SignalIncidentRead)
async def update_single_incident(
    incident_id: uuid.UUID,
    payload: SignalIncidentUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Update details or status of a specific incident."""
    incident = await signal_analyzer_service.update_incident(db, incident_id, payload.model_dump(exclude_unset=True))
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.delete("/incidents/{incident_id}")
async def delete_single_incident(
    incident_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Delete an incident record."""
    success = await signal_analyzer_service.delete_incident(db, incident_id)
    if not success:
        raise HTTPException(status_code=404, detail="Incident not found")
    return {"ok": True, "id": incident_id}


# ── Signal Statistics Routes ──────────────────────────────────────────────────

@router.post("/statistics", response_model=SignalStatisticsRead, status_code=201)
async def create_new_statistics(
    payload: SignalStatisticsCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    """Save historical dashboard statistics logs."""
    try:
        return await signal_analyzer_service.create_statistics(db, payload.model_dump())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to create statistics record: {exc}")


@router.get("/statistics", response_model=list[SignalStatisticsRead])
async def list_all_statistics(
    limit: int = Query(100, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve historical statistics timeline records."""
    try:
        return await signal_analyzer_service.list_statistics(db, limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch statistics: {exc}")
