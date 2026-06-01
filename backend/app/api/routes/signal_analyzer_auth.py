from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Asset
from app.schemas import AssetRead

router = APIRouter(prefix="/signal/analyzer", tags=["signal_analyzer_auth"])


class OperatorAuthenticateRequest(BaseModel):
    operator_id: int = Field(..., ge=1)


class OperatorAuthenticateResponse(BaseModel):
    authenticated: bool
    asset: AssetRead | None = None


@router.post("/authenticate", response_model=OperatorAuthenticateResponse)
async def authenticate_operator_for_signal_analyzer(
    payload: OperatorAuthenticateRequest,
    db: AsyncSession = Depends(get_db),
):
    # Validate operator_id linkage against SIGNAL_ANALYZER assets.
    # Status is expected to be ACTIVE.
    stmt = (
        select(Asset)
        .where(Asset.type == "SIGNAL_ANALYZER")
        .where(Asset.operator_id == payload.operator_id)
        .where(Asset.status == "ACTIVE")
        .limit(1)
    )

    result = await db.execute(stmt)
    asset = result.scalars().first()
    if asset is None:
        raise HTTPException(status_code=403, detail="Operator not authorized for an active Signal Analyzer")

    return {
        "authenticated": True,
        "asset": AssetRead.model_validate(asset),
    }

