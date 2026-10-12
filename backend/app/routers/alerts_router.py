# from http.client import HTTPException
from uuid import UUID

from app.api.debs import get_alert_service
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models import Alert, User
from app.services.alert_service import (
    AlertService,
    acknowledge_alert,
    progress_alert,
    clear_alert,
    list_alerts,
    simulate_alerts_batch,
    get_alert_calendar_data,
    create_df_intersection_alert,
)
from app.schemas import (
    AlertAcknowledgeRequest,
    AlertRead,
    AssignAlertRequest,
    DfIntersectionCreateRequest,
    PaginatedAlertResponse,
)
from app.deps import get_current_user_claims


router = APIRouter(prefix="/alerts", tags=["alerts"])


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


@router.get("", response_model=list[AlertRead] | PaginatedAlertResponse, include_in_schema=False)
@router.get("/", response_model=list[AlertRead] | PaginatedAlertResponse)
async def get_alerts(
    status: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_by: str | None = Query(default=None),
    limit: int | None = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
):
    return await list_alerts(
        db,
        status=status,
        severity=severity,
        search=search,
        sort_by=sort_by,
        limit=limit,
        offset=offset,
    )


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
    payload: AlertAcknowledgeRequest,
    db: AsyncSession = Depends(get_db),
):
    return await acknowledge_alert(db, alert_id, payload.user_id)


@router.post("/{alert_id}/clear")
async def clear_alert_endpoint(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
):
    return await clear_alert(db, alert_id)

@router.post("/{alert_id}/progress")
async def progress_alert_endpoint(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
):
    return await progress_alert(db, alert_id)


@router.get("/calendar")
async def get_alert_calendar(
    view: str,
    year: int | None = None,
    month: int | None = None,
    db: AsyncSession = Depends(get_db),
):
    return await get_alert_calendar_data(
        db=db,
        view=view,
        year=year,
        month=month,
    )



@router.post("/{alert_id}/assign")
async def assign_alert(
    alert_id: UUID,
    payload: AssignAlertRequest,
    db: AsyncSession = Depends(get_db),
):
    alert = await db.get(Alert, alert_id)

    if not alert:
        raise HTTPException(
            status_code=404,
            detail="Alert not found"
        )

    # Assignment only after acknowledgement
    if alert.status != "ACKNOWLEDGED":
        raise HTTPException(
            status_code=400,
            detail="Alert must be acknowledged before assignment"
        )

    user = await db.get(User, payload.user_id)

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    if not user.is_active:
        raise HTTPException(
            status_code=400,
            detail="Cannot assign alert to inactive user"
        )

    alert.assigned_to = user.id

    await db.commit()
    await db.refresh(alert)

    return {
        "message": "Alert assigned successfully",
        "alert_id": alert.id,
        "assigned_to": user.id,
        "username": user.username,
    }




@router.get(
    "/assigned-to-me",
    response_model=list[AlertRead],
)
async def get_my_assigned_alerts(
    claims: dict = Depends(get_current_user_claims),
    alert_service: AlertService = Depends(get_alert_service),
):
    # Get the identity from the validated JWT, never from user input.
    try:
        user_id = UUID(str(claims["sub"]))
    except (KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    alerts = await alert_service.get_my_assigned_alerts(
        user_id=user_id
    )

    return alerts