"""Access event feed and the counters behind the KPI row."""

from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from typing import Optional, Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models import (
    AccessEvent,
    RESULT_DENIED,
    RESULT_FORCED,
    RESULT_GRANTED,
    RESULT_TAILGATE,
)
from ..schemas import EventPage, EventRead
from .serializers import events_to_read


def _day_bounds(reference: Optional[datetime] = None) -> tuple[datetime, datetime]:
    """UTC start/end of the day containing ``reference``.

    "Today" for the KPI counters is a server-local calendar day expressed in
    UTC, so the numbers reset at local midnight rather than at 05:30 IST.
    """
    now = reference or datetime.now().astimezone()
    start_local = datetime.combine(now.date(), time.min, tzinfo=now.tzinfo)
    return (
        start_local.astimezone(timezone.utc),
        (start_local + timedelta(days=1)).astimezone(timezone.utc),
    )


class EventService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ── Feed ─────────────────────────────────────────────────────────────────
    async def recent_events(self, limit: Optional[int] = None) -> list[EventRead]:
        """The operator page's Access Log feed — "ACCESS LOG — TODAY".

        Restricted to events that resolved to a door the operator actually
        added (``door_id`` set) — FaceChk reports punches from every device on
        the tenant, including ones nobody has configured here yet, and those
        would otherwise flood the log with rows no door/zone can be attributed
        to. Use ``discovered_devices()`` to see the unbound ones.

        Also restricted to the current local day, same boundary as
        ``today_counts``: without it, a quiet day would pad the feed with
        older rows, which — since the table only prints "HH:MM:SS" with no
        date — read as if the log were sorted out of order.
        """
        start, end = _day_bounds()
        capped = min(limit or settings.recent_events_limit, 500)
        from ..models import AccessDoor

        result = await self.session.execute(
            select(AccessEvent)
            .join(AccessDoor, AccessEvent.door_id == AccessDoor.id)
            .where(
                AccessDoor.is_active.is_(True),
                AccessEvent.is_orphaned.is_(False),
                AccessEvent.occurred_at >= start,
                AccessEvent.occurred_at < end,
            )
            .order_by(AccessEvent.occurred_at.desc(), AccessEvent.created_at.desc())
            .limit(capped)
        )
        # Images are deliberately left out here — the log table never renders
        # them, and each event's photo would otherwise be duplicated across
        # five response fields (see serializers.event_to_read). The detail
        # modal fetches a single event's images fresh via get_event_details.
        return events_to_read(result.scalars().all(), include_images=False)


    async def page_events(
        self,
        *,
        page: int = 1,
        page_size: int = 50,
        result_filter: Optional[str] = None,
        door_code: Optional[str] = None,
        since: Optional[datetime] = None,
        until: Optional[datetime] = None,
    ) -> EventPage:
        page = max(1, page)
        page_size = max(1, min(page_size, 500))

        stmt = select(AccessEvent).where(AccessEvent.is_orphaned.is_(False))
        count_stmt = select(func.count()).select_from(AccessEvent).where(AccessEvent.is_orphaned.is_(False))

        if result_filter:
            stmt = stmt.where(AccessEvent.result == result_filter)
            count_stmt = count_stmt.where(AccessEvent.result == result_filter)
        if door_code:
            from ..models import AccessDoor           # local import avoids a cycle

            door_id_stmt = select(AccessDoor.id).where(AccessDoor.code == door_code)
            stmt = stmt.where(AccessEvent.door_id.in_(door_id_stmt))
            count_stmt = count_stmt.where(AccessEvent.door_id.in_(door_id_stmt))
        if since:
            stmt = stmt.where(AccessEvent.occurred_at >= since)
            count_stmt = count_stmt.where(AccessEvent.occurred_at >= since)
        if until:
            stmt = stmt.where(AccessEvent.occurred_at < until)
            count_stmt = count_stmt.where(AccessEvent.occurred_at < until)

        total = (await self.session.execute(count_stmt)).scalar_one()
        rows = await self.session.execute(
            stmt.order_by(AccessEvent.occurred_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return EventPage(
            items=events_to_read(rows.scalars().all(), include_images=False),
            total=int(total),
            page=page,
            page_size=page_size,
        )

    # ── Counters ─────────────────────────────────────────────────────────────
    async def today_counts(self) -> tuple[int, int]:
        """(granted, denied) for today. DENIED folds in FORCED and TAILGATE,
        which is what an operator means by "denied today".

        Scoped to events resolved to an added door, same as ``recent_events``
        — otherwise these KPIs count every device on the FaceChk tenant, not
        just the ones this operator has actually configured.
        """
        start, end = _day_bounds()
        from ..models import AccessDoor

        active_doors_subquery = select(AccessDoor.id).where(AccessDoor.is_active.is_(True))

        granted_stmt = (
            select(func.count())
            .select_from(AccessEvent)
            .where(
                AccessEvent.door_id.in_(active_doors_subquery),
                AccessEvent.is_orphaned.is_(False),
                AccessEvent.occurred_at >= start,
                AccessEvent.occurred_at < end,
                AccessEvent.result == RESULT_GRANTED,
            )
        )
        denied_stmt = (
            select(func.count())
            .select_from(AccessEvent)
            .where(
                AccessEvent.door_id.in_(active_doors_subquery),
                AccessEvent.is_orphaned.is_(False),
                AccessEvent.occurred_at >= start,
                AccessEvent.occurred_at < end,
                AccessEvent.result.in_(
                    [RESULT_DENIED, RESULT_FORCED, RESULT_TAILGATE]
                ),
            )
        )
        granted = (await self.session.execute(granted_stmt)).scalar_one()
        denied = (await self.session.execute(denied_stmt)).scalar_one()
        return int(granted), int(denied)

