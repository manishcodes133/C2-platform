"""
Admin Alert Management Service
==============================
Business logic, validation, and database operations for:
- Alert Severities
- Alert Types
- Canonical Modules
- Historical Alert Safety Checks
"""

import logging
import uuid
from typing import Sequence
from fastapi import HTTPException, status
from sqlalchemy import select, func, and_, or_, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import AlertSeverity, AlertType, Alert
from app.core.module_registry import (
    CANONICAL_MODULES,
    MODULE_MAP,
    is_valid_module,
    normalize_module_id,
)
from app.schemas_alert_management import (
    AlertSeverityCreate,
    AlertSeverityUpdate,
    AlertSeverityRead,
    AlertTypeCreate,
    AlertTypeUpdate,
    AlertTypeRead,
    ModuleMetadataRead,
)

logger = logging.getLogger(__name__)


# ── Default Seeds ────────────────────────────────────────────────────────────

DEFAULT_SEVERITIES = [
    {
        "name": "Critical",
        "code": "CRITICAL",
        "priority": 1,
        "color": "#EF4444",
        "description": "Critical level alerts requiring immediate operational intervention",
        "is_active": True,
    },
    {
        "name": "High",
        "code": "HIGH",
        "priority": 2,
        "color": "#F97316",
        "description": "High priority alerts indicating serious events or anomalies",
        "is_active": True,
    },
    {
        "name": "Medium",
        "code": "MEDIUM",
        "priority": 3,
        "color": "#EAB308",
        "description": "Medium priority alerts indicating events of operational interest",
        "is_active": True,
    },
    {
        "name": "Low",
        "code": "LOW",
        "priority": 4,
        "color": "#3B82F6",
        "description": "Low priority informational or routine notifications",
        "is_active": True,
    },
]


# ── Severity Service Methods ─────────────────────────────────────────────────

async def list_severities(
    db: AsyncSession,
    include_inactive: bool = True,
) -> list[AlertSeverityRead]:
    """List all alert severities with associated alert types count."""
    query = select(
        AlertSeverity,
        func.count(AlertType.id).label("alert_types_count")
    ).outerjoin(
        AlertType, AlertType.severity_id == AlertSeverity.id
    ).group_by(AlertSeverity.id).order_by(AlertSeverity.priority.asc())

    if not include_inactive:
        query = query.where(AlertSeverity.is_active.is_(True))

    result = await db.execute(query)
    rows = result.all()

    severities: list[AlertSeverityRead] = []
    for sev, count in rows:
        read_obj = AlertSeverityRead(
            id=sev.id,
            name=sev.name,
            code=sev.code,
            priority=sev.priority,
            color=sev.color,
            description=sev.description,
            is_active=sev.is_active,
            created_at=sev.created_at,
            updated_at=sev.updated_at,
            alert_types_count=count,
        )
        severities.append(read_obj)

    return severities


async def get_severity_by_id(
    db: AsyncSession,
    severity_id: uuid.UUID,
) -> AlertSeverity | None:
    """Retrieve a single severity by its UUID."""
    query = select(AlertSeverity).where(AlertSeverity.id == severity_id)
    result = await db.execute(query)
    return result.scalar_one_or_none()


async def get_severity_by_code(
    db: AsyncSession,
    code: str,
) -> AlertSeverity | None:
    """Retrieve a single severity by its uppercase code."""
    query = select(AlertSeverity).where(
        func.upper(AlertSeverity.code) == code.strip().upper()
    )
    result = await db.execute(query)
    return result.scalar_one_or_none()


async def create_severity(
    db: AsyncSession,
    data: AlertSeverityCreate,
) -> AlertSeverity:
    """Create a new alert severity with uniqueness validations."""
    code = data.code.strip().upper()
    name = data.name.strip()

    # Check unique code
    existing_code = await db.execute(
        select(AlertSeverity).where(func.upper(AlertSeverity.code) == code)
    )
    if existing_code.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Severity with code '{code}' already exists.",
        )

    # Check unique name
    existing_name = await db.execute(
        select(AlertSeverity).where(func.lower(AlertSeverity.name) == name.lower())
    )
    if existing_name.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Severity with name '{name}' already exists.",
        )

    # Check unique priority
    existing_priority = await db.execute(
        select(AlertSeverity).where(AlertSeverity.priority == data.priority)
    )
    if existing_priority.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Severity with priority {data.priority} already exists.",
        )

    severity = AlertSeverity(
        id=uuid.uuid4(),
        name=name,
        code=code,
        priority=data.priority,
        color=data.color,
        description=data.description,
        is_active=data.is_active,
    )
    db.add(severity)
    await db.commit()
    await db.refresh(severity)
    return severity


async def update_severity(
    db: AsyncSession,
    severity_id: uuid.UUID,
    data: AlertSeverityUpdate,
) -> AlertSeverity:
    """Update an existing alert severity with uniqueness validations."""
    severity = await get_severity_by_id(db, severity_id)
    if not severity:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert severity not found.",
        )

    if data.code is not None:
        code = data.code.strip().upper()
        existing = await db.execute(
            select(AlertSeverity).where(
                func.upper(AlertSeverity.code) == code,
                AlertSeverity.id != severity_id,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Severity with code '{code}' already exists.",
            )
        severity.code = code

    if data.name is not None:
        name = data.name.strip()
        existing = await db.execute(
            select(AlertSeverity).where(
                func.lower(AlertSeverity.name) == name.lower(),
                AlertSeverity.id != severity_id,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Severity with name '{name}' already exists.",
            )
        severity.name = name

    if data.priority is not None:
        existing = await db.execute(
            select(AlertSeverity).where(
                AlertSeverity.priority == data.priority,
                AlertSeverity.id != severity_id,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Severity with priority {data.priority} already exists.",
            )
        severity.priority = data.priority

    if data.color is not None:
        severity.color = data.color
    if data.description is not None:
        severity.description = data.description
    if data.is_active is not None:
        severity.is_active = data.is_active

    await db.commit()
    await db.refresh(severity)
    return severity


async def delete_severity(
    db: AsyncSession,
    severity_id: uuid.UUID,
    force_deactivate: bool = False,
) -> dict:
    """
    Safely delete or deactivate a severity.
    Prevents deletion if referenced by alert types or historical runtime alerts.
    """
    severity = await get_severity_by_id(db, severity_id)
    if not severity:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert severity not found.",
        )

    # 1. Check if referenced by any AlertType
    alert_types_ref = await db.execute(
        select(func.count(AlertType.id)).where(AlertType.severity_id == severity_id)
    )
    alert_types_count = alert_types_ref.scalar_one() or 0
    if alert_types_count > 0:
        if force_deactivate:
            severity.is_active = False
            await db.commit()
            return {
                "status": "deactivated",
                "message": f"Severity '{severity.name}' is referenced by {alert_types_count} alert type(s) and was deactivated instead of deleted.",
            }
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete severity '{severity.name}' because it is referenced by {alert_types_count} alert type(s). Deactivate it (is_active=false) instead.",
        )

    # 2. Check if referenced by any historical runtime Alert
    historical_ref = await db.execute(
        select(func.count(Alert.id)).where(
            or_(
                func.upper(Alert.severity) == severity.code.upper(),
                func.upper(Alert.severity) == severity.name.upper(),
            )
        )
    )
    historical_count = historical_ref.scalar_one() or 0
    if historical_count > 0:
        if force_deactivate:
            severity.is_active = False
            await db.commit()
            return {
                "status": "deactivated",
                "message": f"Severity '{severity.name}' is referenced by {historical_count} historical alert(s) and was deactivated instead of deleted.",
            }
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete severity '{severity.name}' because it is referenced by {historical_count} historical alert(s). Deactivate it (is_active=false) instead.",
        )

    # Safe to hard delete
    await db.delete(severity)
    await db.commit()
    return {
        "status": "deleted",
        "message": f"Severity '{severity.name}' deleted successfully.",
    }


# ── Alert Type Service Methods ───────────────────────────────────────────────

def _enrich_alert_type_read(alert_type: AlertType) -> AlertTypeRead:
    """Helper to convert AlertType ORM to AlertTypeRead schema."""
    module_info = MODULE_MAP.get(alert_type.module_id)
    module_name = module_info["name"] if module_info else alert_type.module_id

    severity_read = None
    if alert_type.severity:
        severity_read = AlertSeverityRead(
            id=alert_type.severity.id,
            name=alert_type.severity.name,
            code=alert_type.severity.code,
            priority=alert_type.severity.priority,
            color=alert_type.severity.color,
            description=alert_type.severity.description,
            is_active=alert_type.severity.is_active,
            created_at=alert_type.severity.created_at,
            updated_at=alert_type.severity.updated_at,
        )

    return AlertTypeRead(
        id=alert_type.id,
        module_id=alert_type.module_id,
        module_name=module_name,
        name=alert_type.name,
        code=alert_type.code,
        description=alert_type.description,
        severity_id=alert_type.severity_id,
        severity=severity_read,
        is_active=alert_type.is_active,
        created_at=alert_type.created_at,
        updated_at=alert_type.updated_at,
    )


async def list_alert_types(
    db: AsyncSession,
    module_id: str | None = None,
    severity_id: uuid.UUID | None = None,
    include_inactive: bool = True,
) -> list[AlertTypeRead]:
    """List alert types with optional module/severity filters."""
    query = select(AlertType).options(
        selectinload(AlertType.severity)
    ).order_by(AlertType.created_at.asc())

    if module_id:
        normalized = normalize_module_id(module_id)
        if not normalized or not is_valid_module(normalized):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid module_id '{module_id}'. Must be one of the canonical modules.",
            )
        query = query.where(AlertType.module_id == normalized)

    if severity_id:
        query = query.where(AlertType.severity_id == severity_id)

    if not include_inactive:
        query = query.where(AlertType.is_active.is_(True))

    result = await db.execute(query)
    types = result.scalars().all()

    return [_enrich_alert_type_read(t) for t in types]


async def get_alert_type_by_id(
    db: AsyncSession,
    alert_type_id: uuid.UUID,
) -> AlertType | None:
    """Retrieve a single alert type by ID with its severity relation."""
    query = select(AlertType).options(
        selectinload(AlertType.severity)
    ).where(AlertType.id == alert_type_id)
    result = await db.execute(query)
    return result.scalar_one_or_none()


async def get_alert_type_by_code(
    db: AsyncSession,
    code: str,
) -> AlertType | None:
    """Retrieve a single alert type by its unique code."""
    query = select(AlertType).options(
        selectinload(AlertType.severity)
    ).where(func.upper(AlertType.code) == code.strip().upper())
    result = await db.execute(query)
    return result.scalar_one_or_none()


async def create_alert_type(
    db: AsyncSession,
    data: AlertTypeCreate,
) -> AlertTypeRead:
    """Create a new alert type with module and severity validations."""
    # 1. Validate module_id
    module_id = normalize_module_id(data.module_id)
    if not module_id or not is_valid_module(module_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid module_id '{data.module_id}'.",
        )

    # 2. Validate severity_id exists
    severity = await get_severity_by_id(db, data.severity_id)
    if not severity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Severity with ID '{data.severity_id}' does not exist.",
        )

    # 3. Validate unique code
    code = data.code.strip().upper()
    existing = await get_alert_type_by_code(db, code)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Alert type with code '{code}' already exists.",
        )

    alert_type = AlertType(
        id=uuid.uuid4(),
        module_id=module_id,
        name=data.name.strip(),
        code=code,
        description=data.description,
        severity_id=data.severity_id,
        is_active=data.is_active,
    )
    db.add(alert_type)
    await db.commit()

    # Re-fetch with relationship
    refreshed = await get_alert_type_by_id(db, alert_type.id)
    return _enrich_alert_type_read(refreshed)


async def update_alert_type(
    db: AsyncSession,
    alert_type_id: uuid.UUID,
    data: AlertTypeUpdate,
) -> AlertTypeRead:
    """Update an existing alert type with validations."""
    alert_type = await get_alert_type_by_id(db, alert_type_id)
    if not alert_type:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert type not found.",
        )

    if data.module_id is not None:
        module_id = normalize_module_id(data.module_id)
        if not module_id or not is_valid_module(module_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid module_id '{data.module_id}'.",
            )
        alert_type.module_id = module_id

    if data.severity_id is not None:
        severity = await get_severity_by_id(db, data.severity_id)
        if not severity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Severity with ID '{data.severity_id}' does not exist.",
            )
        alert_type.severity_id = data.severity_id
        alert_type.severity = severity

    if data.code is not None:
        code = data.code.strip().upper()
        existing = await db.execute(
            select(AlertType).where(
                func.upper(AlertType.code) == code,
                AlertType.id != alert_type_id,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Alert type with code '{code}' already exists.",
            )
        alert_type.code = code

    if data.name is not None:
        alert_type.name = data.name.strip()
    if data.description is not None:
        alert_type.description = data.description
    if data.is_active is not None:
        alert_type.is_active = data.is_active

    await db.commit()
    refreshed = await get_alert_type_by_id(db, alert_type.id)
    return _enrich_alert_type_read(refreshed)


async def delete_alert_type(
    db: AsyncSession,
    alert_type_id: uuid.UUID,
    force_deactivate: bool = False,
) -> dict:
    """
    Safely delete or deactivate an alert type.
    Prevents deletion if referenced by historical runtime alerts.
    """
    alert_type = await get_alert_type_by_id(db, alert_type_id)
    if not alert_type:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert type not found.",
        )

    # Check historical runtime alerts in alerts table
    historical_ref = await db.execute(
        select(func.count(Alert.id)).where(
            or_(
                func.upper(Alert.alert_type) == alert_type.code.upper(),
                func.upper(Alert.alert_name) == alert_type.name.upper(),
            )
        )
    )
    historical_count = historical_ref.scalar_one() or 0

    if historical_count > 0:
        if force_deactivate:
            alert_type.is_active = False
            await db.commit()
            return {
                "status": "deactivated",
                "message": f"Alert type '{alert_type.name}' is referenced by {historical_count} historical alert(s) and was deactivated instead of deleted.",
            }
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete alert type '{alert_type.name}' because it is referenced by {historical_count} historical alert(s). Deactivate it (is_active=false) instead.",
        )

    await db.delete(alert_type)
    await db.commit()
    return {
        "status": "deleted",
        "message": f"Alert type '{alert_type.name}' deleted successfully.",
    }


# ── Module Metadata Service Methods ──────────────────────────────────────────

async def list_modules(db: AsyncSession) -> list[ModuleMetadataRead]:
    """
    List canonical modules along with counts of active and total configured alert types.
    """
    # Count alert types per module
    counts_query = select(
        AlertType.module_id,
        func.count(AlertType.id).label("total_count"),
        func.count(AlertType.id).filter(AlertType.is_active.is_(True)).label("active_count"),
    ).group_by(AlertType.module_id)

    result = await db.execute(counts_query)
    count_map = {row.module_id: (row.active_count, row.total_count) for row in result.all()}

    modules_res: list[ModuleMetadataRead] = []
    for mod in CANONICAL_MODULES:
        mod_id = mod["id"]
        active_cnt, total_cnt = count_map.get(mod_id, (0, 0))
        modules_res.append(
            ModuleMetadataRead(
                id=mod_id,
                code=mod["code"],
                name=mod["name"],
                description=mod["description"],
                category=mod["category"],
                active_alert_types_count=active_cnt,
                total_alert_types_count=total_cnt,
            )
        )

    return modules_res
