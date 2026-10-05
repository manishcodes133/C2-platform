"""
Admin Alert Management Schemas
==============================
Pydantic schemas for severities, alert types, and module metadata.
"""

import uuid
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.core.module_registry import normalize_module_id, is_valid_module, MODULE_MAP


# ── Severity Schemas ─────────────────────────────────────────────────────────

class AlertSeverityBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Display name e.g. Critical")
    code: str = Field(..., min_length=1, max_length=50, description="Unique code e.g. CRITICAL")
    priority: int = Field(..., ge=1, le=100, description="Priority integer (1 = Highest)")
    color: str = Field(default="#64748B", max_length=50, description="Hex color or CSS color string")
    description: str | None = Field(default=None, description="Detailed severity description")
    is_active: bool = Field(default=True, description="Whether severity is active")

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str) -> str:
        return v.strip().upper().replace(" ", "_")

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return v.strip()


class AlertSeverityCreate(AlertSeverityBase):
    pass


class AlertSeverityUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    code: str | None = Field(default=None, min_length=1, max_length=50)
    priority: int | None = Field(default=None, ge=1, le=100)
    color: str | None = Field(default=None, max_length=50)
    description: str | None = None
    is_active: bool | None = None

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str | None) -> str | None:
        if v is not None:
            return v.strip().upper().replace(" ", "_")
        return v

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str | None) -> str | None:
        if v is not None:
            return v.strip()
        return v


class AlertSeverityRead(AlertSeverityBase):
    id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None
    alert_types_count: int | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Alert Type Schemas ───────────────────────────────────────────────────────

class AlertTypeBase(BaseModel):
    module_id: str = Field(..., description="Canonical module ID (e.g. RADAR, VMS, ELECTRIC_FENCE)")
    name: str = Field(..., min_length=1, max_length=150, description="Display name e.g. Fence Cut Detected")
    code: str = Field(..., min_length=1, max_length=100, description="Unique code e.g. EF_FENCE_CUT")
    description: str | None = Field(default=None, description="Alert type description")
    severity_id: uuid.UUID = Field(..., description="Foreign key reference to alert_severities.id")
    is_active: bool = Field(default=True, description="Whether alert type is active")

    @field_validator("module_id")
    @classmethod
    def validate_and_normalize_module(cls, v: str) -> str:
        normalized = normalize_module_id(v)
        if not normalized or not is_valid_module(normalized):
            raise ValueError(f"Invalid module_id '{v}'. Must be one of the canonical modules.")
        return normalized

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str) -> str:
        return v.strip().upper().replace(" ", "_")

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return v.strip()


class AlertTypeCreate(AlertTypeBase):
    pass


class AlertTypeUpdate(BaseModel):
    module_id: str | None = None
    name: str | None = Field(default=None, min_length=1, max_length=150)
    code: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    severity_id: uuid.UUID | None = None
    is_active: bool | None = None

    @field_validator("module_id")
    @classmethod
    def validate_and_normalize_module(cls, v: str | None) -> str | None:
        if v is not None:
            normalized = normalize_module_id(v)
            if not normalized or not is_valid_module(normalized):
                raise ValueError(f"Invalid module_id '{v}'. Must be one of the canonical modules.")
            return normalized
        return v

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str | None) -> str | None:
        if v is not None:
            return v.strip().upper().replace(" ", "_")
        return v

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str | None) -> str | None:
        if v is not None:
            return v.strip()
        return v


class AlertTypeRead(AlertTypeBase):
    id: uuid.UUID
    module_name: str | None = None
    severity: AlertSeverityRead | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Module Metadata Schema ───────────────────────────────────────────────────

class PredefinedAlertTypeRead(BaseModel):
    module_id: str
    name: str
    code: str
    default_severity: str
    description: str


class ModuleMetadataRead(BaseModel):
    id: str
    code: str
    name: str
    description: str
    category: str
    active_alert_types_count: int = 0
    total_alert_types_count: int = 0

    model_config = ConfigDict(from_attributes=True)

