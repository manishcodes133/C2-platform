"""Mapping from route templates to audit action names.

The middleware records every authenticated state-changing request. Routes in
``ROUTE_ACTIONS`` get a curated action / resource; every other route gets a
stable generic name derived from its template (``generic_action``), so nothing
state-changing is silently unnamed.

(method, route template) -> (action, resource_type, path parameter holding the resource id)
"""

from __future__ import annotations

import re
from typing import Optional

ROUTE_ACTIONS: dict[tuple[str, str], tuple[str, str, Optional[str]]] = {
    # Alerts
    ("POST", "/alerts/{alert_id}/ack"): ("alert.acknowledge", "alert", "alert_id"),
    ("POST", "/alerts/{alert_id}/clear"): ("alert.clear", "alert", "alert_id"),
    ("POST", "/alerts/{alert_id}/progress"): ("alert.progress", "alert", "alert_id"),
    # SOP
    ("POST", "/sop/alert/{alert_id}/launch"): ("sop.launch", "alert", "alert_id"),
    ("POST", "/sop/steps/{step_id}/complete"): ("sop.step_complete", "sop_step", "step_id"),
    ("POST", "/sop/steps/{step_id}/note"): ("sop.step_note", "sop_step", "step_id"),
    # VMS
    ("POST", "/api/vms/events/{event_id}/acknowledge"): ("vms.event_acknowledge", "vms_event", "event_id"),
    ("POST", "/api/vms/cameras/{camera_id}/live"): ("vms.camera_live", "camera", "camera_id"),
    ("POST", "/api/vms/cameras/{camera_id}/select"): ("camera.select", "camera", "camera_id"),
    ("DELETE", "/api/vms/cameras/{camera_id}/select"): ("camera.deselect", "camera", "camera_id"),
    ("PATCH", "/api/vms/cameras/{camera_id}/location"): ("camera.update", "camera", "camera_id"),
    ("POST", "/api/cameras/stream-token"): ("stream.token_issue", "camera", None),
    # Rules
    ("POST", "/api/rules"): ("rule.create", "rule", None),
    ("PUT", "/api/rules/{rule_id}"): ("rule.update", "rule", "rule_id"),
    ("PATCH", "/api/rules/{rule_id}/enabled"): ("rule.enable", "rule", "rule_id"),
    ("DELETE", "/api/rules/{rule_id}"): ("rule.delete", "rule", "rule_id"),
    ("POST", "/api/rules/{rule_id}/versions/{version}/restore"): ("rule.restore", "rule", "rule_id"),
    # Users / roles / permissions
    ("POST", "/users/"): ("user.create", "user", None),
    ("PUT", "/users/{user_id}"): ("user.update", "user", "user_id"),
    ("DELETE", "/users/{user_id}"): ("user.delete", "user", "user_id"),
    ("POST", "/roles/"): ("role.create", "role", None),
    ("PUT", "/roles/{role_id}"): ("role.update", "role", "role_id"),
    ("DELETE", "/roles/{role_id}"): ("role.delete", "role", "role_id"),
    ("POST", "/roles/{role_id}/permissions"): ("role.permission_grant", "role", "role_id"),
    ("DELETE", "/roles/{role_id}/permissions/{permission_id}"): ("role.permission_revoke", "role", "role_id"),
    ("POST", "/permissions/"): ("permission.create", "permission", None),
    ("POST", "/roles/inheritance"): ("role.inheritance_add", "role", None),
    ("POST", "/roles/workflows/decodio-read-operator"): ("role.workflow_apply", "role", None),
    ("POST", "/auth/change-password"): ("auth.change_password", "user", None),
    # Assets / buildings
    ("POST", "/assets"): ("asset.create", "asset", None),
    ("POST", "/assets/"): ("asset.create", "asset", None),
    ("PUT", "/assets/{asset_id}"): ("asset.update", "asset", "asset_id"),
    ("DELETE", "/assets/{asset_id}"): ("asset.delete", "asset", "asset_id"),
    ("POST", "/api/access-control/buildings"): ("building.create", "building", None),
    ("PUT", "/api/access-control/buildings/{code}"): ("building.update", "building", "code"),
    ("DELETE", "/api/access-control/buildings/{code}"): ("building.delete", "building", "code"),
    ("POST", "/api/buildings"): ("building.create", "building", None),
    ("PUT", "/api/buildings/{code}"): ("building.update", "building", "code"),
    ("DELETE", "/api/buildings/{code}"): ("building.delete", "building", "code"),
    ("PATCH", "/api/access-control/doors/{code}"): ("door.update", "door", "code"),
    ("POST", "/api/access-control/doors/{code}/command"): ("door.command", "door", "code"),
    ("POST", "/api/access-control/doors/{code}/grant"): ("door.grant", "door", "code"),
    # Sensitive / operational endpoints (named so they are easy to find in the audit log)
    ("POST", "/mode/set"): ("system.mode_set", "system", None),
    ("POST", "/debug/force-flush"): ("system.force_flush", "system", None),
    ("DELETE", "/system/dlq"): ("system.dlq_clear", "system", None),
    ("POST", "/system/multi-sim/start"): ("system.multi_sim_start", "system", None),
    ("POST", "/system/multi-sim/stop"): ("system.multi_sim_stop", "system", None),
    ("POST", "/system/sim-client/config"): ("system.sim_client_config", "system", None),
    ("POST", "/anti-drone/jammer/activate"): ("antidrone.jammer_activate", "jammer", None),
    ("POST", "/anti-drone/jammer/deactivate"): ("antidrone.jammer_deactivate", "jammer", None),
    ("POST", "/anti-drone/track/{track_id}/lock"): ("antidrone.track_lock", "track", "track_id"),
    ("POST", "/api/vms/exports"): ("vms.export_create", "vms_export", None),
    ("DELETE", "/api/vms/exports/{export_id}"): ("vms.export_cancel", "vms_export", "export_id"),
    ("POST", "/api/vms/provider/reset"): ("vms.provider_reset", "vms_provider", None),
    ("POST", "/api/vms/mediamtx/paths"): ("vms.mediamtx_path_add", "mediamtx_path", None),
    ("DELETE", "/api/vms/mediamtx/paths/{name}"): ("vms.mediamtx_path_remove", "mediamtx_path", "name"),
    ("POST", "/api/vms/configurations"): ("vms.config_create", "vms_config", None),
    ("PUT", "/api/vms/configurations/{config_id}"): ("vms.config_update", "vms_config", "config_id"),
    ("DELETE", "/api/vms/configurations/{config_id}"): ("vms.config_delete", "vms_config", "config_id"),
    ("POST", "/api/vms/events"): ("vms.event_create", "vms_event", None),
    ("POST", "/reports/generate"): ("report.generate", "report", None),
    ("POST", "/reports/generate-download"): ("report.generate", "report", None),
    # Audit log itself
    ("GET", "/api/audit-logs"): ("audit.view", "audit_log", None),
    ("GET", "/api/audit-logs/{log_id}"): ("audit.view", "audit_log", "log_id"),
    ("GET", "/api/audit-logs/export"): ("audit.export", "audit_log", None),
}

_VERBS = {"POST": "create", "PUT": "update", "PATCH": "update", "DELETE": "delete", "GET": "view"}
_PARAM = re.compile(r"^\{.+\}$")


def generic_action(method: str, template: str) -> tuple[str, str, Optional[str]]:
    """Derive (action, resource_type, id_param) from a route template, e.g.
    ``POST /api/vms/cameras/{camera_id}/ptz`` -> ``vms.cameras.ptz.create``."""
    segments = [s for s in template.split("/") if s]
    statics = [s for s in segments if not _PARAM.match(s) and s != "api"]
    params = [s.strip("{}").split(":")[0] for s in segments if _PARAM.match(s)]
    resource_type = statics[-1] if statics else "root"
    # Prefer the collection a path parameter hangs off (…/cameras/{id}/ptz -> cameras).
    for i, seg in enumerate(segments):
        if _PARAM.match(seg) and i > 0 and not _PARAM.match(segments[i - 1]):
            resource_type = segments[i - 1]
            break
    name = ".".join(s.replace("-", "_") for s in statics) or "root"
    action = f"{name}.{_VERBS.get(method.upper(), method.lower())}"
    return action[:100], resource_type[:64], (params[0] if params else None)


def resolve_route(method: str, template: str) -> tuple[str, str, Optional[str]]:
    return ROUTE_ACTIONS.get((method.upper(), template)) or generic_action(method, template)
