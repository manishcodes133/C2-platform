"""
Admin Alert Management Router
=============================
REST endpoints for configuring:
- Module -> Alert Type -> Severity
"""

import uuid
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_user_claims, require_permission
from app.schemas_alert_management import (
    AlertSeverityCreate,
    AlertSeverityUpdate,
    AlertSeverityRead,
    AlertTypeCreate,
    AlertTypeUpdate,
    AlertTypeRead,
    ModuleMetadataRead,
    PredefinedAlertTypeRead,
)
from app.services import alert_management_service as service

router = APIRouter(prefix="/api/admin/alert-management", tags=["admin-alert-management"])


# ── Canonical Modules & Predefined Types ─────────────────────────────────────

@router.get("/modules", response_model=list[ModuleMetadataRead])
async def get_modules(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """List all canonical C2 Platform modules and their alert configuration status."""
    return await service.list_modules(db)


@router.get("/predefined-types", response_model=dict[str, list[PredefinedAlertTypeRead]])
async def get_predefined_types(
    module_id: str | None = Query(default=None, description="Optional canonical module ID to filter"),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """Retrieve predefined canonical alert types per module."""
    return service.get_predefined_alert_types(module_id=module_id)



# ── Alert Severities ─────────────────────────────────────────────────────────

@router.get("/severities", response_model=list[AlertSeverityRead])
async def get_severities(
    include_inactive: bool = Query(default=True, description="Include inactive severities"),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """List all alert severities sorted by priority (Critical=1, High=2, Medium=3, Low=4)."""
    return await service.list_severities(db, include_inactive=include_inactive)


@router.post("/severities", response_model=AlertSeverityRead, status_code=status.HTTP_201_CREATED)
async def create_severity(
    payload: AlertSeverityCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """Create a new alert severity level."""
    severity = await service.create_severity(db, payload)
    return AlertSeverityRead.model_validate(severity)


@router.get("/severities/{severity_id}", response_model=AlertSeverityRead)
async def get_severity(
    severity_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """Retrieve a specific alert severity by UUID."""
    severity = await service.get_severity_by_id(db, severity_id)
    if not severity:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Alert severity not found.")
    return AlertSeverityRead.model_validate(severity)


@router.put("/severities/{severity_id}", response_model=AlertSeverityRead)
async def update_severity(
    severity_id: uuid.UUID,
    payload: AlertSeverityUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """Update an existing alert severity."""
    severity = await service.update_severity(db, severity_id, payload)
    return AlertSeverityRead.model_validate(severity)


@router.delete("/severities/{severity_id}")
async def delete_severity(
    severity_id: uuid.UUID,
    force_deactivate: bool = Query(
        default=False,
        description="If true and references exist, deactivates (is_active=false) instead of failing."
    ),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """
    Delete or deactivate an alert severity.
    Protected against accidental deletion when referenced by alert types or historical runtime alerts.
    """
    return await service.delete_severity(db, severity_id, force_deactivate=force_deactivate)


# ── Alert Types ──────────────────────────────────────────────────────────────

@router.get("/types", response_model=list[AlertTypeRead])
async def get_alert_types(
    module_id: str | None = Query(default=None, description="Filter by canonical module ID (e.g. RADAR, VMS)"),
    severity_id: uuid.UUID | None = Query(default=None, description="Filter by severity UUID"),
    include_inactive: bool = Query(default=True, description="Include inactive alert types"),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """List configured alert types, optionally filtered by module or severity."""
    return await service.list_alert_types(
        db,
        module_id=module_id,
        severity_id=severity_id,
        include_inactive=include_inactive,
    )


@router.post("/types", response_model=AlertTypeRead, status_code=status.HTTP_201_CREATED)
async def create_alert_type(
    payload: AlertTypeCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """Create a new module alert type."""
    return await service.create_alert_type(db, payload)


@router.get("/types/{alert_type_id}", response_model=AlertTypeRead)
async def get_alert_type(
    alert_type_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "read")),
):
    """Retrieve a specific alert type by UUID."""
    alert_type = await service.get_alert_type_by_id(db, alert_type_id)
    if not alert_type:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Alert type not found.")
    return service._enrich_alert_type_read(alert_type)


@router.put("/types/{alert_type_id}", response_model=AlertTypeRead)
async def update_alert_type(
    alert_type_id: uuid.UUID,
    payload: AlertTypeUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """Update an existing alert type (e.g. modify mapped severity or status)."""
    return await service.update_alert_type(db, alert_type_id, payload)


@router.delete("/types/{alert_type_id}")
async def delete_alert_type(
    alert_type_id: uuid.UUID,
    force_deactivate: bool = Query(
        default=False,
        description="If true and historical alerts exist, deactivates (is_active=false) instead of failing."
    ),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("alert_management", "write")),
):
    """
    Delete or deactivate an alert type.
    Protected against breaking historical runtime alerts.
    """
    return await service.delete_alert_type(db, alert_type_id, force_deactivate=force_deactivate)
