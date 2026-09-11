"""Credential-holder queries against the mirrored FaceChk roster."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import AccessEmployee
from ..schemas import EmployeePage, EmployeeRead
from .serializers import employee_to_read


class EmployeeService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def page_employees(
        self,
        *,
        page: int = 1,
        page_size: int = 50,
        search: Optional[str] = None,
        status: Optional[str] = None,
    ) -> EmployeePage:
        page = max(1, page)
        page_size = max(1, min(page_size, 500))

        stmt = select(AccessEmployee)
        count_stmt = select(func.count()).select_from(AccessEmployee)

        if search:
            needle = f"%{search.lower()}%"
            clause = or_(
                func.lower(AccessEmployee.name).like(needle),
                func.lower(AccessEmployee.employee_code).like(needle),
            )
            stmt = stmt.where(clause)
            count_stmt = count_stmt.where(clause)
        if status:
            stmt = stmt.where(AccessEmployee.status == status)
            count_stmt = count_stmt.where(AccessEmployee.status == status)

        total = (await self.session.execute(count_stmt)).scalar_one()
        rows = await self.session.execute(
            stmt.order_by(AccessEmployee.name)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return EmployeePage(
            items=[employee_to_read(row) for row in rows.scalars().all()],
            total=int(total),
            page=page,
            page_size=page_size,
        )

    async def get_by_code(self, employee_code: str) -> Optional[AccessEmployee]:
        result = await self.session.execute(
            select(AccessEmployee).where(
                AccessEmployee.employee_code == employee_code
            )
        )
        return result.scalars().one_or_none()

    async def set_access_level(
        self, employee_code: str, access_level: int
    ) -> Optional[EmployeeRead]:
        employee = await self.get_by_code(employee_code)
        if employee is None:
            return None
        employee.access_level = access_level
        await self.session.commit()
        await self.session.refresh(employee)
        return employee_to_read(employee)
