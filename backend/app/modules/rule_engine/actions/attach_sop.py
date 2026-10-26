"""attach_sop action — launches the platform's existing SOP workflow on the
alert created by a preceding create_alert action in the same walk.

Reuses app.services.sop_service.launch_sop (the exact function
POST /sop/alert/{alert_id}/launch calls) rather than duplicating any SOP
logic. launch_sop requires the target alert to be ACKNOWLEDGED — a rule has
no human operator to do that, so this action acknowledges the alert first
(via the existing acknowledge_alert service) when it's still NEW. Both
acknowledgement and launch are attributed to no user (user_id=None — both
FKs are nullable) since there is no human actor behind an automated rule.

Never runs during a dry-run: evaluate_rule(dry_run=True) replaces the
executor with a stub that returns a canned result without ever calling
into the actions registry, so this module's function body is simply never
reached — see engine/walker.py.

The db session here is shared across every action in the walk (see
dispatcher._process_event), not the fresh, request-scoped session
acknowledge_alert/launch_sop normally get called with. SQLAlchemy 2.x
autobegins a transaction on the session's first use after a commit — a
preceding create_alert action already commits once and then re-reads the
alert, which autobegins a new transaction — so acknowledge_alert's own
``async with db.begin():`` collides ("A transaction is already begun on
this Session") unless that transaction is closed out first.
"""

from __future__ import annotations

from typing import Any

from app import audit
from ..engine.fields import SOP_CODES
from app.services.alert_service import acknowledge_alert
from app.services.sop_service import launch_sop

from .registry import action


@action("attach_sop")
async def attach_sop(params: dict[str, Any], context: dict[str, Any], db: Any) -> dict[str, Any]:
    sop_code = params.get("sop_code")
    if sop_code not in SOP_CODES:
        raise ValueError(f"Unknown SOP '{sop_code}'. Available SOPs: {', '.join(sorted(SOP_CODES))}")

    last_alert = context.get("_last_alert")
    if not last_alert or not last_alert.get("id"):
        raise ValueError("attach_sop requires a preceding create_alert action earlier in the same rule")

    alert_id = last_alert["id"]

    if db.in_transaction():
        await db.commit()

    if last_alert.get("status") != "ACKNOWLEDGED":
        await acknowledge_alert(db, alert_id, user_id=None)
        audit.log_system(
            "alert.acknowledge",
            "alert",
            alert_id,
            {"alert_id": alert_id, "rule_id": context.get("_rule_id"), "rule_version": context.get("_rule_version")},
        )

    sop_data = await launch_sop(db, alert_id, user_id=None)
    audit.log_system(
        "sop.launch",
        "alert",
        alert_id,
        {
            "alert_id": alert_id,
            "sop_id": sop_data.get("id"),
            "rule_id": context.get("_rule_id"),
            "rule_version": context.get("_rule_version"),
        },
    )
    # launch_sop (the SOP workflow, deliberately untouched) always creates the
    # platform's single SOP template, and SOP_CODES holds exactly that code, so
    # the code chosen in the rule and the launched one are the same. Fail
    # loudly if a second template is ever added without launch_sop learning
    # the choice, rather than silently launching the wrong one.
    if sop_data["sop_code"] != sop_code:
        raise ValueError(
            f"SOP '{sop_code}' was requested but the SOP workflow launched '{sop_data['sop_code']}'"
        )
    return {"status": "launched", "sop_id": sop_data["id"], "sop_code": sop_data["sop_code"]}
