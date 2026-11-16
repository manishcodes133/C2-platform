import logging
import uuid
from uuid import UUID

from app.api.debs import get_alert_service

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.models import Alert, AlertAssignment, User
from app.services.alert_service import (
    AlertService,
    acknowledge_alert,
    progress_alert,
    clear_alert,
    list_alerts,
    get_alert_calendar_data,
    create_df_intersection_alert,
)
from app.schemas import (
    AlertAcknowledgeRequest,
    AlertAcknowledgeResponse,
    AlertRead,
    AssignAlertRequest,
    DfIntersectionCreateRequest,
    PaginatedAlertResponse,
)
from app import audit
from app.deps import get_current_user_claims, session_user_id


logger = logging.getLogger(__name__)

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

# @router.post("/{alert_id}/ack")
# async def ack_alert(
#     alert_id: UUID,
#     payload: AlertAcknowledgeRequest | None = None,
#     db: AsyncSession = Depends(get_db),
#     claims: dict = Depends(get_current_user_claims),
# ):
#     try:
#         user_id = UUID(str(claims["sub"]))

#         print("!!!!!!!!!!!!!!!!!",user_id)
#     except (KeyError, ValueError, TypeError):
#         raise HTTPException(
#             status_code=401,
#             detail="Invalid token subject",
#         )

#     if payload and payload.user_id and payload.user_id != user_id:
#         logger.warning(
#             "alerts.ack body user_id ignored alert=%s session_user=%s body_user=%s",
#             alert_id,
#             user_id,
#             payload.user_id,
#         )
#         print(
#                     "alerts.ack body user_id ignored alert= session_user= body_user",
#                     alert_id,
#                     user_id,
#                     payload.user_id,
#                 )
        
#     print("@@@@@@@@@@@@@@@")
#     result = await acknowledge_alert(
#         db,
#         str(alert_id),
#         user_id,
#     )

#     print("$$$$$$$$$$$",result)

#     audit.log(
#         "alert.acknowledge",
#         "alert",
#         str(alert_id),
#         {"alert_id": str(alert_id)},
#     )

#     return result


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



# @router.post("/{alert_id}/assign")
# async def assign_alert(
#     alert_id: UUID,
#     payload: AssignAlertRequest,
#     db: AsyncSession = Depends(get_db),
# ):
#     alert = await db.get(Alert, alert_id)

#     if not alert:
#         raise HTTPException(
#             status_code=404,
#             detail="Alert not found"
#         )

#     # Assignment only after acknowledgement
#     if alert.status != "ACKNOWLEDGED":
#         raise HTTPException(
#             status_code=400,
#             detail="Alert must be acknowledged before assignment"
#         )

#     user = await db.get(User, payload.user_id)

#     if not user:
#         raise HTTPException(
#             status_code=404,
#             detail="User not found"
#         )

#     if not user.is_active:
#         raise HTTPException(
#             status_code=400,
#             detail="Cannot assign alert to inactive user"
#         )

#     alert.assigned_to = user.id

#     await db.commit()
#     await db.refresh(alert)

#     return {
#         "message": "Alert assigned successfully",
#         "alert_id": alert.id,
#         "assigned_to": user.id,
#         "username": user.username,
#     }

# from uuid import UUID
# from fastapi import Depends, HTTPException
# from sqlalchemy import select
# from sqlalchemy.ext.asyncio import AsyncSession


@router.post("/{alert_id}/assign")
async def assign_alert(
    alert_id: UUID,
    payload: AssignAlertRequest,
    db: AsyncSession = Depends(get_db),
):
    # Load alert AND its existing assigned users eagerly
    # result = await db.execute(
    #     select(Alert)
    #     .options(selectinload(Alert.assigned_users))
    #     .where(Alert.id == alert_id)
    # )
    result = await db.execute(
        select(Alert)
        .options(
            selectinload(Alert.alert_assignments)
            .selectinload(AlertAssignment.user)
        )
        .where(Alert.id == alert_id)
    )

    alert = result.scalar_one_or_none()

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

    # Remove duplicate user IDs while preserving order
    user_ids = list(dict.fromkeys(payload.user_ids))

    if not user_ids:
        raise HTTPException(
            status_code=400,
            detail="At least one user must be selected"
        )

    # Fetch all requested users
    result = await db.execute(
        select(User).where(User.id.in_(user_ids))
    )

    users = result.scalars().all()

    # Check missing users
    found_user_ids = {user.id for user in users}
    missing_ids = set(user_ids) - found_user_ids

    if missing_ids:
        raise HTTPException(
            status_code=404,
            detail={
                "message": "Some users were not found",
                "missing_user_ids": [
                    str(uid) for uid in missing_ids
                ],
            }
        )

    # Check inactive users
    inactive_users = [
        user.username
        for user in users
        if not user.is_active
    ]

    if inactive_users:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Cannot assign alert to inactive users",
                "inactive_users": inactive_users,
            }
        )

    # Preserve the order of user_ids
    users_by_id = {user.id: user for user in users}
    ordered_users = [users_by_id[uid] for uid in user_ids]

    # Replace existing assignments
    alert.assigned_users = ordered_users

    await db.commit()

    return {
        "message": "Alert assigned successfully",
        "alert_id": str(alert.id),
        "assigned_users": [
            {
                "user_id": str(user.id),
                "username": user.username,
            }
            for user in ordered_users
        ],
        "total_assigned": len(ordered_users),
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

@router.post(
    "/{alert_id}/acknowledge",
    response_model=AlertAcknowledgeResponse,
)
async def acknowledge_alert2(
    alert_id: UUID,
    claims: dict = Depends(get_current_user_claims),
    alert_service: AlertService = Depends(get_alert_service),
):
    try:
        user_id = UUID(str(claims["sub"]))
    except (KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        )

    acknowledged = await alert_service.acknowledge_alert2(
        alert_id=alert_id,
        user_id=user_id,
    )

    if not acknowledged:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert not found or not assigned to this user",
        )

    return AlertAcknowledgeResponse(
        alert_id=alert_id,
        acknowledged=True,
        message="Alert acknowledged successfully",
    )