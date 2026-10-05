import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.services.alert_service import (
    acknowledge_alert,
    progress_alert,
    clear_alert,
    list_alerts,
    simulate_alerts_batch,
    get_alert_calendar_data,
    create_df_intersection_alert,
)
from app.schemas import AlertAcknowledgeRequest, AlertRead, DfIntersectionCreateRequest
from app import audit
from app.deps import get_current_user_claims, session_user_id


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/alerts", tags=["alerts"])


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


@router.get("", response_model=list[AlertRead], include_in_schema=False)
@router.get("/", response_model=list[AlertRead])
async def get_alerts(
    status: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
):
    return await list_alerts(db, status)


@router.post("/df-intersection")
async def create_df_intersection_alert_endpoint(
    payload: DfIntersectionCreateRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
):
    return await create_df_intersection_alert(db, payload)


@router.post("/simulate")
async def simulate_alerts(
    count: int = Query(default=50, ge=1, le=200),
    _claims: dict = Depends(get_current_user_claims),
    db: AsyncSession = Depends(get_db),
):
    return await simulate_alerts_batch(db, count)


@router.post("/{alert_id}/ack")
async def ack_alert(
    alert_id: str,
    payload: AlertAcknowledgeRequest | None = None,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    # The acknowledging user is always the authenticated session's user. A
    # body user_id is still accepted for backward compatibility with older
    # clients but is ignored — rejecting a mismatch would break clients that
    # send a stale/cached id, and honouring it would let anyone ack as
    # anyone. A mismatch is logged as a possible spoofing attempt.
    try:
        user_id = uuid.UUID(str(claims["sub"]))
    except (KeyError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token subject")

    if payload is not None and payload.user_id is not None and payload.user_id != user_id:
        logger.warning(
            "alerts.ack body user_id ignored alert=%s session_user=%s body_user=%s",
            alert_id, user_id, payload.user_id,
        )

    result = await acknowledge_alert(db, alert_id, user_id)
    audit.log("alert.acknowledge", "alert", alert_id, {"alert_id": alert_id})
    return result


@router.post("/{alert_id}/clear")
async def clear_alert_endpoint(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    # The alerts table has no cleared_by column (acknowledged_by is the ack
    # actor and must not be overwritten), so the actor is logged, not stored.
    logger.info("alerts.clear alert=%s user=%s", alert_id, session_user_id(claims))
    result = await clear_alert(db, alert_id)
    audit.log("alert.clear", "alert", alert_id, {"alert_id": alert_id})
    return result

@router.post("/{alert_id}/progress")
async def progress_alert_endpoint(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    logger.info("alerts.progress alert=%s user=%s", alert_id, session_user_id(claims))
    result = await progress_alert(db, alert_id)
    audit.log("alert.progress", "alert", alert_id, {"alert_id": alert_id})
    return result


@router.get("/calendar")
async def get_alert_calendar(
    view: str,
    year: int | None = None,
    month: int | None = None,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    return await get_alert_calendar_data(
        db=db,
        view=view,
        year=year,
        month=month,
    )