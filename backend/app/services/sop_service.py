from datetime import datetime
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Alert, SopInstance, SopStepInstance
from app.core.websocket_manager import manager


DEFAULT_SOP_STEPS = [
    {
        "step_order": 1,
        "title": "VERIFY SIGNAL DATA",
        "description": "Validate incoming signal, alert source, location and severity.",
    },
    {
        "step_order": 2,
        "title": "CROSS-CHECK RF / DF / JAMMER DATA",
        "description": "Check related module data before taking operational action.",
    },
    {
        "step_order": 3,
        "title": "CONFIRM OPERATIONAL IMPACT",
        "description": "Confirm whether the alert impacts active operations.",
    },
    {
        "step_order": 4,
        "title": "RESOLVE ALERT",
        "description": "Resolve the alert after SOP verification is completed.",
    },
]


def serialize_step(step: SopStepInstance):
    return {
        "id": str(step.id),
        "step_order": step.step_order,
        "title": step.title,
        "description": step.description,
        "status": step.status,
        "assigned_to": str(step.assigned_to) if step.assigned_to else None,
        "started_at": step.started_at,
        "completed_at": step.completed_at,
        "note": step.note,
    }


def serialize_sop(sop: SopInstance):
    return {
        "id": str(sop.id),
        "alert_id": str(sop.alert_id),
        "sop_code": sop.sop_code,
        "status": sop.status,
        "launched_by": str(sop.launched_by) if sop.launched_by else None,
        "launched_at": sop.launched_at,
        "completed_at": sop.completed_at,
        "steps": [serialize_step(step) for step in sorted(sop.steps, key=lambda x: x.step_order)],
    }


async def get_sop_by_alert(db: AsyncSession, alert_id):
    result = await db.execute(
        select(SopInstance).where(SopInstance.alert_id == alert_id)
    )
    sop = result.scalar_one_or_none()

    if not sop:
        return None

    await db.refresh(sop, ["steps"])
    return serialize_sop(sop)


async def launch_sop(db: AsyncSession, alert_id, user_id):
    alert_result = await db.execute(select(Alert).where(Alert.id == alert_id))
    alert = alert_result.scalar_one_or_none()

    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    if alert.status != "ACKNOWLEDGED":
        raise HTTPException(
            status_code=400,
            detail="SOP can be launched only after alert is ACKNOWLEDGED",
        )

    existing = await get_sop_by_alert(db, alert_id)
    if existing:
        return existing

    sop = SopInstance(
        alert_id=alert_id,
        launched_by=user_id,
        status="IN_PROGRESS",
    )

    db.add(sop)
    await db.flush()

    for index, step_data in enumerate(DEFAULT_SOP_STEPS):
        step = SopStepInstance(
            sop_id=sop.id,
            step_order=step_data["step_order"],
            title=step_data["title"],
            description=step_data["description"],
            status="ACTIVE" if index == 0 else "PENDING",
            assigned_to=user_id if index == 0 else None,
            started_at=datetime.utcnow() if index == 0 else None,
        )
        db.add(step)

    alert_result = await db.execute(select(Alert).where(Alert.id == alert_id))
    alert = alert_result.scalar_one()
    alert.updated_at = datetime.utcnow()

    await db.commit()
    await db.refresh(sop, ["steps"])

    sop_data = serialize_sop(sop)

    from app.services.alert_service import get_alert_by_id

    await manager.broadcast(
        {
            "event": "sop_launched",
            "sop": sop_data,
        }
    )
    
    alert_data = await get_alert_by_id(db, alert_id)
    await manager.broadcast({
        "event": "alert_updated",
        "alert": alert_data
    })

    return sop_data


# async def complete_sop_step(db: AsyncSession, step_id, note: str | None = None):
#     result = await db.execute(
#         select(SopStepInstance).where(SopStepInstance.id == step_id)
#     )
#     step = result.scalar_one_or_none()

#     if not step:
#         raise HTTPException(status_code=404, detail="SOP step not found")

#     if step.status != "ACTIVE":
#         raise HTTPException(status_code=400, detail="Only ACTIVE step can be completed")

#     step.status = "COMPLETED"
#     step.completed_at = datetime.utcnow()

#     if note:
#         step.note = note

#     next_result = await db.execute(
#         select(SopStepInstance)
#         .where(
#             SopStepInstance.sop_id == step.sop_id,
#             SopStepInstance.step_order == step.step_order + 1,
#         )
#     )
#     next_step = next_result.scalar_one_or_none()

#     if next_step:
#         next_step.status = "ACTIVE"
#         next_step.started_at = datetime.utcnow()
#         next_step.assigned_to = step.assigned_to
#     else:
#         sop_result = await db.execute(
#             select(SopInstance).where(SopInstance.id == step.sop_id)
#         )
#         sop = sop_result.scalar_one()
#         sop.status = "COMPLETED"
#         sop.completed_at = datetime.utcnow()

#     sop_for_alert = await db.execute(select(SopInstance).where(SopInstance.id == step.sop_id))
#     sop_record = sop_for_alert.scalar_one()

#     alert_result = await db.execute(select(Alert).where(Alert.id == sop_record.alert_id))
#     alert = alert_result.scalar_one()
#     alert.updated_at = datetime.utcnow()

#     await db.commit()

#     sop_result = await db.execute(
#         select(SopInstance).where(SopInstance.id == step.sop_id)
#     )
#     sop = sop_result.scalar_one()
#     await db.refresh(sop, ["steps"])

#     sop_data = serialize_sop(sop)

#     await manager.broadcast(
#         {
#             "event": "sop_step_completed",
#             "sop": sop_data,
#         }
#     )

#     from app.services.alert_service import get_alert_by_id
#     alert_data = await get_alert_by_id(db, sop_record.alert_id)
#     await manager.broadcast({
#         "event": "alert_updated",
#         "alert": alert_data
#     })

#     return sop_data


async def complete_sop_step(
    db: AsyncSession,
    step_id,
    user_id,
    note: str | None = None
):
    # 1. Get SOP step
    result = await db.execute(
        select(SopStepInstance).where(
            SopStepInstance.id == step_id
        )
    )
    step = result.scalar_one_or_none()

    if not step:
        raise HTTPException(
            status_code=404,
            detail="SOP step not found"
        )

    # 2. Get associated SOP
    sop_result = await db.execute(
        select(SopInstance).where(
            SopInstance.id == step.sop_id
        )
    )
    sop = sop_result.scalar_one_or_none()

    if not sop:
        raise HTTPException(
            status_code=404,
            detail="SOP instance not found"
        )

    # 3. Verify user assignment against alert_assignments
    assignment_result = await db.execute(
        text("""
            SELECT 1
            FROM public.alert_assignments
            WHERE alert_id = CAST(:alert_id AS UUID)
              AND user_id = CAST(:user_id AS UUID)
              AND acknowledged = true
            LIMIT 1
        """),
        {
            "alert_id": str(sop.alert_id),
            "user_id": str(user_id)
        }
    )

    is_assigned = assignment_result.scalar_one_or_none()

    if is_assigned is None:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned to this alert and cannot complete this SOP step OR you have not acknowledge"
        )

    # 4. Validate step status
    if step.status != "ACTIVE":
        raise HTTPException(
            status_code=400,
            detail="Only ACTIVE step can be completed"
        )

    # 5. Complete current step
    step.status = "COMPLETED"
    step.completed_at = datetime.utcnow()

    step.completed_by = user_id

    if note:
        step.note = note

    # 6. Activate next step
    next_result = await db.execute(
        select(SopStepInstance).where(
            SopStepInstance.sop_id == step.sop_id,
            SopStepInstance.step_order == step.step_order + 1,
        )
    )

    next_step = next_result.scalar_one_or_none()

    if next_step:
        next_step.status = "ACTIVE"
        next_step.started_at = datetime.utcnow()
        next_step.assigned_to = step.assigned_to

    else:
        # All steps completed
        sop.status = "COMPLETED"
        sop.completed_at = datetime.utcnow()

    # 7. Update associated alert
    alert_result = await db.execute(
        select(Alert).where(
            Alert.id == sop.alert_id
        )
    )

    alert = alert_result.scalar_one_or_none()

    if alert:
        alert.updated_at = datetime.utcnow()

    # 8. Commit changes
    await db.commit()

    # 9. Refresh SOP and serialize
    await db.refresh(sop, ["steps"])

    sop_data = serialize_sop(sop)

    # 10. Broadcast SOP update
    await manager.broadcast({
        "event": "sop_step_completed",
        "sop": sop_data,
    })

    # 11. Broadcast alert update
    from app.services.alert_service import get_alert_by_id

    alert_data = await get_alert_by_id(db, sop.alert_id)

    await manager.broadcast({
        "event": "alert_updated",
        "alert": alert_data
    })

    return sop_data


async def add_sop_step_note(db: AsyncSession, step_id, note: str):
    result = await db.execute(
        select(SopStepInstance).where(SopStepInstance.id == step_id)
    )
    step = result.scalar_one_or_none()

    if not step:
        raise HTTPException(status_code=404, detail="SOP step not found")

    step.note = note
    await db.commit()

    return {"step_id": str(step.id), "note": step.note}