"""One-off backfill: create Alerts rows for access_events already in the DB.

The access-control -> alerts bridge (see
``app.modules.access_control.services.alert_bridge``) only fires for events
ingested from here on. This script surfaces the history that predates it.

Safe to re-run: an access event that already has a matching alert (matched via
the ``other.access_event_id`` marker) is skipped.

Usage (from the backend/ directory, with the venv active):
    python tools/backfill_access_control_alerts.py
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.database import AsyncSessionLocal
from app.models import Alert
from app.modules.access_control.models import AccessEvent
from app.modules.access_control.services.alert_bridge import push_access_event_alert

PROGRESS_EVERY = 200


async def main() -> None:
    async with AsyncSessionLocal() as session:
        existing = await session.execute(
            select(Alert.other["access_event_id"].astext).where(
                Alert.alert_type == "ACCESS_CONTROL"
            )
        )
        already_done = {row for row in existing.scalars().all() if row}

        result = await session.execute(
            select(AccessEvent).order_by(AccessEvent.occurred_at.asc())
        )
        events = result.scalars().all()

        created = 0
        skipped = 0
        for event in events:
            if str(event.id) in already_done:
                skipped += 1
                continue
            await push_access_event_alert(session, event)
            created += 1
            if created % PROGRESS_EVERY == 0:
                print(f"...{created} alerts created so far")

        print(
            f"Backfill complete: {created} alerts created, {skipped} already "
            f"present, {len(events)} total access events"
        )


if __name__ == "__main__":
    asyncio.run(main())
