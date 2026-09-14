"""Credential-holder schemas, mirrored from FaceChk AMS."""

from __future__ import annotations

from typing import List, Optional

from pydantic import Field

from .common import CamelModel, SnakeModel


class EmployeeRead(CamelModel):
    id: str = Field(description="FaceChk employee_id")
    name: str
    email: Optional[str] = None
    designation: Optional[str] = None
    office: Optional[str] = None
    department: Optional[str] = None
    shift: Optional[str] = None
    contract_type: Optional[str] = None
    status: str = "ACTIVE"
    enrolled: bool = False
    access_level: int = 1
    synced_at: Optional[str] = None


class EmployeePage(CamelModel):
    items: List[EmployeeRead] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 50


class EmployeeAccessLevelUpdate(SnakeModel):
    """Access level is a local concept; FaceChk has no equivalent field."""

    access_level: int = Field(ge=1, le=3)
