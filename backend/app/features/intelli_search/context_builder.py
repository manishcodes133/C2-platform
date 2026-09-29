import re
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Tuple, Optional

from sqlalchemy import select, func, desc, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Alert, Asset, VMSCamera, SignalIncident, RadarTrack
from app.modules.vms.models.event import VMSCameraEvent
from app.modules.vms.models.incident import VMSIncident
from app.modules.access_control.models import AccessDoor, AccessBuilding

logger = logging.getLogger(__name__)


def parse_limit_from_query(text: str, default_limit: int = 10) -> Optional[int]:
    text_lower = text.lower()
    match = re.search(r'\b(\d+)\b', text_lower)
    if match:
        val = int(match.group(1))
        if 1 <= val <= 100000:
            return val
    if "all" in text_lower or "every" in text_lower or "whole" in text_lower:
        return 10000
    word_to_num = {
        "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
        "twenty": 20, "thirty": 30, "fifty": 50, "hundred": 100,
        "thousand": 1000
    }
    for word, num in word_to_num.items():
        if re.search(r'\b' + word + r'\b', text_lower):
            return num
    return default_limit


def parse_ordinal_from_query(text: str) -> Optional[int]:
    ordinals = {
        "first": 0, "1st": 0,
        "second": 1, "2nd": 1,
        "third": 2, "3rd": 2,
        "fourth": 3, "4th": 3,
        "fifth": 4, "5th": 4,
        "sixth": 5, "6th": 5,
        "seventh": 6, "7th": 6,
        "eighth": 7, "8th": 7,
        "ninth": 8, "9th": 8,
        "tenth": 9, "10th": 9,
    }
    text_lower = text.lower()
    for word, idx in ordinals.items():
        if re.search(r'\b' + word + r'\b', text_lower):
            return idx
    match = re.search(r'\b(?:asset|item|number|#)\s*(\d+)\b', text_lower)
    if match:
        val = int(match.group(1))
        if val >= 1:
            return val - 1
    return None


def is_pagination_query(text: str) -> bool:
    t = text.lower().strip()
    if any(kw in t for kw in ["next", "continue", "next page", "show more", "more alerts", "give me more", "subsequent"]):
        return True
    if re.search(r'\b(?:show|give|get|display|fetch)\s+(?:me\s+)?(?:the\s+)?next\b', t):
        return True
    if re.search(r'\b\d+\s+(?:more|next)\b', t):
        return True
    return False


def parse_pagination_limit(text: str, default_limit: int = 10) -> int:
    t = text.lower()
    m1 = re.search(r'\b(?:next|more)\s*(\d+)\b', t)
    if m1:
        val = int(m1.group(1))
        if 1 <= val <= 100000:
            return val
    m2 = re.search(r'\b(\d+)\s*(?:more|next|alerts)\b', t)
    if m2:
        val = int(m2.group(1))
        if 1 <= val <= 100000:
            return val
    word_to_num = {
        "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
        "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "hundred": 100,
        "thousand": 1000
    }
    for word, num in word_to_num.items():
        if re.search(r'\b' + word + r'\b', t):
            return num
    return default_limit


def resolve_pagination_context(question: str, history: Optional[List[Dict[str, str]]]) -> Tuple[str, int, int, bool]:
    """
    Resolves multi-turn pagination context.
    Returns (resolved_query, offset, limit, is_pagination)
    """
    if not is_pagination_query(question) or not history:
        limit = parse_limit_from_query(question, default_limit=10)
        return question, 0, limit, False

    user_msgs = [h.get("content", "") for h in history if h.get("role") == "user"]
    if not user_msgs:
        limit = parse_limit_from_query(question, default_limit=10)
        return question, 0, limit, False

    original_query = None
    orig_idx = -1
    for idx in range(len(user_msgs) - 1, -1, -1):
        msg = user_msgs[idx]
        if not is_pagination_query(msg):
            original_query = msg
            orig_idx = idx
            break

    if not original_query or orig_idx == -1:
        original_query = user_msgs[0]
        orig_idx = 0

    accumulated_offset = 0
    for idx in range(orig_idx, len(user_msgs)):
        msg = user_msgs[idx]
        if idx == orig_idx:
            page_lim = parse_limit_from_query(msg, default_limit=10)
            accumulated_offset = page_lim
        else:
            page_lim = parse_pagination_limit(msg, default_limit=10)
            accumulated_offset += page_lim

    current_limit = parse_pagination_limit(question, default_limit=10)
    logger.info("[INTELL-I PAGINATION] Resolved question='%s' -> original='%s', offset=%d, limit=%d",
                question, original_query, accumulated_offset, current_limit)

    return original_query, accumulated_offset, current_limit, True



class ContextBuilder:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def build_context(self, question: str, history: Optional[List[Dict[str, str]]] = None) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
        """
        Analyses user question intent, queries existing C2 platform models,
        and returns (structured_context_dict, source_info_list).
        Uses DB-side aggregations and tight LIMITs for high performance.
        Supports multi-turn context resolution.
        """
        q_lower = question.lower()
        effective_q = q_lower

        # Pagination & Multi-turn context resolution
        resolved_page_q, page_offset, page_limit, is_paginating = resolve_pagination_context(question, history)
        pronouns = ["they", "them", "ones", "it", "these", "this", "those", "which camera", "where are", "status of", "second", "first", "third", "fourth", "2nd", "1st", "3rd", "4th", "second one", "this asset", "the asset"]

        if is_paginating:
            effective_q = resolved_page_q.lower()
            logger.info("[INTELL-I] Pagination active: effective_q='%s', offset=%d, limit=%d", effective_q, page_offset, page_limit)
        elif history and any(p in q_lower for p in pronouns):
            last_user_msgs = [h.get("content", "") for h in history if h.get("role") == "user"]
            if last_user_msgs:
                prev_text = last_user_msgs[-1].lower()
                effective_q = f"{prev_text} {q_lower}"
                logger.info("[INTELL-I] Resolved multi-turn query: '%s'", effective_q)

        q_eval = effective_q.lower()
        now = datetime.now(timezone.utc)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        one_hour_ago = now - timedelta(hours=1)
        twenty_four_hours_ago = now - timedelta(hours=24)

        context: Dict[str, Any] = {
            "current_time_utc": now.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "question": question,
            "resolved_question": effective_q if effective_q != q_lower else question,
        }
        sources: List[Dict[str, Any]] = []

        # Determine time scope
        if "last hour" in q_eval or "past hour" in q_eval or "1 hour" in q_eval:
            time_scope = "last_hour"
            cutoff_time: Optional[datetime] = one_hour_ago
        elif "24 hour" in q_eval or "past day" in q_eval or "yesterday" in q_eval:
            time_scope = "last_24h"
            cutoff_time = twenty_four_hours_ago
        elif "today" in q_eval or "incident" in q_eval or "incidents" in q_eval:
            time_scope = "today"
            cutoff_time = today_start
        else:
            time_scope = "all_recent"
            cutoff_time = None

        context["time_scope"] = time_scope
        context["filter_start_time_utc"] = cutoff_time.strftime("%Y-%m-%d %H:%M:%S UTC") if cutoff_time else "ALL_TIME"

        # Intent detection
        has_alerts_kw = any(w in q_eval for w in ["alert", "alerts", "incident", "incidents", "critical", "unresolved", "frequent", "severity", "breach", "threat", "latest", "how many alerts", "count alerts"]) or is_paginating
        has_cameras_kw = any(w in q_eval for w in ["camera", "cameras", "vms", "offline camera", "video", "stream", "rtsp"])
        has_incidents_kw = any(w in q_eval for w in ["incident", "incidents", "breach", "case"])
        has_radar_kw = any(w in q_eval for w in ["radar track", "drone", "rf", "restricted zone", "track speed"])
        has_assets_kw = any(w in q_eval for w in ["asset", "assets", "device", "devices", "motion detector", "direction finder", "df", "jammer", "sensor", "signal analyzer", "intersection", "status", "health", "radar"])

        if not (has_alerts_kw or has_cameras_kw or has_incidents_kw or has_radar_kw or has_assets_kw):
            include_alerts = True
            include_cameras = True
            include_incidents = True
            include_radar = False
            include_assets = True
        else:
            include_alerts = has_alerts_kw or has_incidents_kw
            include_cameras = has_cameras_kw and not is_paginating
            include_incidents = has_incidents_kw and not is_paginating
            include_radar = has_radar_kw and not is_paginating
            include_assets = (has_assets_kw or ("asset" in q_eval or "device" in q_eval)) and not is_paginating

        logger.info(
            "[INTELL-I] Interpreted question='%s', resolved='%s', intent: alerts=%s, cameras=%s, incidents=%s, radar=%s, assets=%s, time_scope=%s",
            question, effective_q, include_alerts, include_cameras, include_incidents, include_radar, include_assets, time_scope
        )

        # ── 1. ALERTS CONTEXT ──────────────────────────────────────────────────
        if include_alerts:
            alerts_data, alert_count = await self._get_alerts_context(q_eval, cutoff_time, offset=page_offset, limit=page_limit)
            context["alerts_summary"] = alerts_data
            if alert_count > 0:
                sources.append({"type": "alerts", "count": alert_count})

        # ── 2. VMS CAMERAS CONTEXT ─────────────────────────────────────────────
        if include_cameras:
            cameras_data, camera_count = await self._get_cameras_context(cutoff_time)
            context["cameras_summary"] = cameras_data
            if camera_count > 0:
                sources.append({"type": "cameras", "count": camera_count})

        # ── 3. VMS INCIDENTS CONTEXT ───────────────────────────────────────────
        if include_incidents:
            incidents_data, incident_count = await self._get_incidents_context(q_eval, cutoff_time)
            context["incidents_summary"] = incidents_data
            if incident_count > 0:
                sources.append({"type": "incidents", "count": incident_count})

        # ── 4. RADAR & SIGNAL THREATS CONTEXT ─────────────────────────────────
        if include_radar:
            radar_data, radar_count = await self._get_radar_context(cutoff_time)
            context["radar_summary"] = radar_data
            if radar_count > 0:
                sources.append({"type": "radar_tracks", "count": radar_count})

        # ── 5. ASSETS CONTEXT ──────────────────────────────────────────────────
        if include_assets:
            assets_data, asset_count = await self._get_assets_context(q_eval)
            context["assets_summary"] = assets_data
            if asset_count > 0:
                sources.append({"type": "assets", "count": asset_count})

        return context, sources

    async def _get_alerts_context(self, q_lower: str, cutoff_time: Optional[datetime], offset: int = 0, limit: int = 10) -> Tuple[Dict[str, Any], int]:
        data: Dict[str, Any] = {}

        def _apply_filters(stmt):
            if cutoff_time:
                stmt = stmt.where(Alert.created_at >= cutoff_time)
            if "critical" in q_lower:
                stmt = stmt.where(func.lower(Alert.severity) == "critical")
            elif "unresolved" in q_lower:
                stmt = stmt.where(Alert.status.notin_(["RESOLVED", "resolved"]))

            if "radar" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%radar%"), func.lower(Alert.alert_name).like("%radar%")))
            elif "jammer" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%jammer%"), func.lower(Alert.alert_name).like("%jammer%")))
            elif "direction" in q_lower or " df " in f" {q_lower} " or q_lower.strip() == "df":
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%direction%"), func.lower(Alert.alert_name).like("%direction%")))
            elif "motion" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%motion%"), func.lower(Alert.alert_name).like("%motion%")))
            elif "temperature" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%temperature%"), func.lower(Alert.alert_name).like("%temperature%")))
            elif "fence" in q_lower or "breach" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%fence%"), func.lower(Alert.alert_name).like("%fence%")))
            elif "optical" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%optical%"), func.lower(Alert.alert_name).like("%optical%")))
            elif "signal" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%signal%"), func.lower(Alert.alert_name).like("%signal%")))
            elif "camera" in q_lower or "cameras" in q_lower or "vms" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%camera%"), func.lower(Alert.alert_name).like("%camera%")))
            elif "access control" in q_lower or "access_control" in q_lower or "access" in q_lower or "door" in q_lower:
                stmt = stmt.where(or_(func.lower(Alert.alert_type).like("%access_control%"), func.lower(Alert.alert_name).like("%access control%")))
            return stmt

        # 1. Total count with initial cutoff filter
        stmt_total = _apply_filters(select(func.count(Alert.id)))
        total_alerts = (await self.session.execute(stmt_total)).scalar() or 0

        # Fallback: If 0 alerts found with cutoff_time, query without cutoff_time
        if total_alerts == 0 and cutoff_time is not None:
            cutoff_time = None
            stmt_total_fb = _apply_filters(select(func.count(Alert.id)))
            total_fb = (await self.session.execute(stmt_total_fb)).scalar() or 0
            if total_fb > 0:
                total_alerts = total_fb

        # 2. Severity breakdown via SQL GROUP BY
        stmt_sev = _apply_filters(select(Alert.severity, func.count(Alert.id))).group_by(Alert.severity)
        sev_results = (await self.session.execute(stmt_sev)).all()
        severity_breakdown = {str(sev).upper(): cnt for sev, cnt in sev_results if sev}

        # 3. Status breakdown via SQL GROUP BY
        stmt_stat = _apply_filters(select(Alert.status, func.count(Alert.id))).group_by(Alert.status)
        stat_results = (await self.session.execute(stmt_stat)).all()
        status_breakdown = {str(st).upper(): cnt for st, cnt in stat_results if st}

        # 4. Top 5 alert types via SQL GROUP BY and ORDER BY count DESC
        stmt_types = _apply_filters(select(Alert.alert_type, func.count(Alert.id).label("cnt"))).group_by(Alert.alert_type).order_by(desc("cnt")).limit(5)
        type_results = (await self.session.execute(stmt_types)).all()
        most_frequent_types = [{"type": alert_type or "Unknown", "count": cnt} for alert_type, cnt in type_results]

        # 5. Top Cameras by Alert Count (if camera asked)
        top_cameras_list = []
        if "camera" in q_lower or "cameras" in q_lower or "which camera" in q_lower:
            stmt_cams = select(Asset.name, func.count(Alert.id).label("cnt"))\
                .join(Alert, Alert.asset_id == Asset.id)\
                .group_by(Asset.name)\
                .order_by(desc("cnt"))\
                .limit(5)
            cam_res = (await self.session.execute(stmt_cams)).all()
            top_cameras_list = [{"camera_name": name or "Unknown Camera", "alert_count": cnt} for name, cnt in cam_res]

        # 6. Representative sample with deterministic pagination
        limit_n = limit
        offset_n = offset

        query_list = _apply_filters(select(
            Alert.id, Alert.alert_name, Alert.alert_type, Alert.severity, Alert.status, Alert.description, Alert.created_at, Alert.occurrence_count,
            func.ST_Y(func.ST_GeomFromWKB(Alert.location)).label("lat"),
            func.ST_X(func.ST_GeomFromWKB(Alert.location)).label("lon"),
            Asset.name.label("asset_name"),
            func.ST_Y(func.ST_GeomFromWKB(Asset.location)).label("asset_lat"),
            func.ST_X(func.ST_GeomFromWKB(Asset.location)).label("asset_lon")
        ).outerjoin(Asset, Alert.asset_id == Asset.id))

        query_list = query_list.order_by(desc(Alert.created_at), desc(Alert.id)).offset(offset_n).limit(limit_n)
        alerts_list = (await self.session.execute(query_list)).all()

        recent_alerts_formatted = []
        for aid, name, a_type, sev, stat, descr, created_at, occ, lat, lon, asset_name, asset_lat, asset_lon in alerts_list:
            final_lat = float(lat) if lat is not None else (float(asset_lat) if asset_lat is not None else None)
            final_lon = float(lon) if lon is not None else (float(asset_lon) if asset_lon is not None else None)
            recent_alerts_formatted.append({
                "id": str(aid) if aid else None,
                "alert_name": name or "Unnamed Alert",
                "alert_type": a_type or "Unknown",
                "severity": sev or "MEDIUM",
                "status": stat or "NEW",
                "description": descr or "",
                "created_at": created_at.strftime("%Y-%m-%d %H:%M:%S UTC") if created_at else "N/A",
                "occurrence_count": occ or 1,
                "camera": asset_name or "N/A",
                "latitude": final_lat,
                "longitude": final_lon
            })

        # 7. Hourly time series aggregation query
        stmt_time = _apply_filters(select(
            func.date_trunc('hour', Alert.created_at).label("hour_bin"),
            func.count(Alert.id).label("cnt")
        ).group_by("hour_bin").order_by("hour_bin"))
        try:
            time_res = (await self.session.execute(stmt_time)).all()
            time_series_formatted = [
                {"label": h_bin.strftime("%H:00") if h_bin else "N/A", "count": int(cnt)}
                for h_bin, cnt in time_res
            ]
        except Exception:
            time_series_formatted = []

        # 8. Occurrence-count spread per severity — feeds the range/dumbbell/
        # bullet/box-ish chart families with a real min/avg/max instead of a
        # single flat count.
        stmt_occ = _apply_filters(
            select(
                Alert.severity,
                func.min(Alert.occurrence_count),
                func.avg(Alert.occurrence_count),
                func.max(Alert.occurrence_count),
            )
        ).group_by(Alert.severity)
        occ_res = (await self.session.execute(stmt_occ)).all()
        occurrence_stats_by_severity = {
            str(sev).upper(): {
                "min": float(mn) if mn is not None else 0.0,
                "avg": float(av) if av is not None else 0.0,
                "max": float(mx) if mx is not None else 0.0,
            }
            for sev, mn, av, mx in occ_res if sev
        }

        # 9. Severity x Status matrix — feeds heatmap/matrix/treemap/sankey/
        # network/chord/venn families with a real 2-dimensional breakdown.
        stmt_matrix = _apply_filters(
            select(Alert.severity, Alert.status, func.count(Alert.id))
        ).group_by(Alert.severity, Alert.status)
        matrix_res = (await self.session.execute(stmt_matrix)).all()
        severity_status_matrix = [
            {"severity": str(sev).upper(), "status": str(stat).upper(), "count": cnt}
            for sev, stat, cnt in matrix_res if sev and stat
        ]

        data["total_in_period"] = total_alerts
        data["severity_breakdown"] = severity_breakdown
        data["status_breakdown"] = status_breakdown
        data["most_frequent_alert_types"] = most_frequent_types
        data["time_series_buckets"] = time_series_formatted
        data["occurrence_stats_by_severity"] = occurrence_stats_by_severity
        data["severity_status_matrix"] = severity_status_matrix
        data["offset"] = offset_n
        data["limit"] = limit_n
        if top_cameras_list:
            data["top_cameras_by_alerts"] = top_cameras_list
        data["representative_samples"] = recent_alerts_formatted

        logger.info("[INTELL-I] DB Query executed against 'alerts' table, matching count=%d, returned records=%d", total_alerts, len(recent_alerts_formatted))
        return data, total_alerts

    async def _get_cameras_context(self, cutoff_time: Optional[datetime]) -> Tuple[Dict[str, Any], int]:
        data: Dict[str, Any] = {}

        stmt_cams = select(VMSCamera.status, func.count(VMSCamera.id)).group_by(VMSCamera.status)
        cam_status_res = (await self.session.execute(stmt_cams)).all()
        camera_status_breakdown = {str(st).upper(): cnt for st, cnt in cam_status_res if st}

        stmt_all_cams = select(
            VMSCamera.id, VMSCamera.name, VMSCamera.status, VMSCamera.location, VMSCamera.provider
        ).limit(20)
        cams_rows = (await self.session.execute(stmt_all_cams)).all()

        formatted_cams = []
        for cid, name, stat, loc, prov in cams_rows:
            formatted_cams.append({
                "id": str(cid) if cid else None,
                "name": name or "Unnamed Camera",
                "type": "CAMERA",
                "status": (stat or "ONLINE").upper(),
                "ip_address": prov or "VMS",
                "location": str(loc) if loc else "N/A",
                "provider": prov or "VMS",
            })

        # Every VMSCamera row has its own asset_id pointing at an Asset row that is
        # ALSO type=CAMERA (see the VMSCamera<->Asset relationship) — the same
        # physical camera, not a second one. Excluding those already-counted
        # asset_ids here is what keeps this from double-counting every camera.
        vms_camera_asset_ids = select(VMSCamera.asset_id)
        stmt_asset_cams = select(
            Asset.id, Asset.name, Asset.type, Asset.status, Asset.signal_source, Asset.frequency,
            Asset.ip_address, Asset.device_code, Asset.height_m, Asset.range_m, Asset.bearing_deg, Asset.fov_deg, Asset.created_at
        ).where(func.upper(Asset.type) == "CAMERA", Asset.id.notin_(vms_camera_asset_ids)).limit(10)
        asset_cams = (await self.session.execute(stmt_asset_cams)).all()
        for aid, name, atype, astat, sig, freq, ip, dcode, h_m, r_m, b_deg, fov, created_at in asset_cams:
            formatted_cams.append({
                "id": str(aid) if aid else None,
                "name": name or "Camera Asset",
                "type": atype or "CAMERA",
                "status": (astat or "ONLINE").upper(),
                "signal_source": sig,
                "frequency": freq,
                "ip_address": ip,
                "device_code": dcode,
                "height_m": h_m,
                "range_m": r_m,
                "bearing_deg": b_deg,
                "fov_deg": fov,
                "created_at": created_at.strftime("%Y-%m-%d %H:%M:%S UTC") if created_at else None,
            })

        total_cameras_count = len(formatted_cams) if len(formatted_cams) > 0 else (await self.session.execute(select(func.count(VMSCamera.id)))).scalar() or 0
        data["total_cameras"] = total_cameras_count
        data["status_breakdown"] = camera_status_breakdown
        data["camera_samples"] = formatted_cams

        return data, total_cameras_count

    async def _get_incidents_context(self, q_lower: str, cutoff_time: Optional[datetime]) -> Tuple[Dict[str, Any], int]:
        data: Dict[str, Any] = {}

        stmt_total_inc = select(func.count(VMSIncident.id))
        if cutoff_time:
            stmt_total_inc = stmt_total_inc.where(VMSIncident.created_at >= cutoff_time)
        total_incidents_in_period = (await self.session.execute(stmt_total_inc)).scalar() or 0

        query_inc = select(
            VMSIncident.title, VMSIncident.incident_type, VMSIncident.severity, VMSIncident.status, VMSIncident.location, VMSIncident.created_at
        )
        if cutoff_time:
            query_inc = query_inc.where(VMSIncident.created_at >= cutoff_time)

        if "critical" in q_lower:
            query_inc = query_inc.where(func.lower(VMSIncident.severity) == "critical")

        query_inc = query_inc.order_by(desc(VMSIncident.created_at)).limit(5)
        incidents_list = (await self.session.execute(query_inc)).all()

        incidents_formatted = []
        for title, inc_type, sev, stat, loc, created_at in incidents_list:
            incidents_formatted.append({
                "title": title,
                "incident_type": inc_type or "General",
                "severity": sev or "MEDIUM",
                "status": stat or "OPEN",
                "location": loc or "N/A",
                "created_at": created_at.strftime("%Y-%m-%d %H:%M:%S UTC") if created_at else "N/A"
            })

        data["total_incidents_in_period"] = total_incidents_in_period
        data["recent_incidents"] = incidents_formatted

        return data, total_incidents_in_period

    async def _get_radar_context(self, cutoff_time: Optional[datetime]) -> Tuple[Dict[str, Any], int]:
        data: Dict[str, Any] = {}
        stmt = select(
            RadarTrack.track_id, RadarTrack.drone_type, RadarTrack.status, RadarTrack.threat_level, RadarTrack.speed_kmh, RadarTrack.is_approaching, RadarTrack.in_restricted_zone
        )
        if cutoff_time:
            stmt = stmt.where(RadarTrack.last_updated >= cutoff_time)
        stmt = stmt.order_by(desc(RadarTrack.last_updated)).limit(5)

        tracks = (await self.session.execute(stmt)).all()

        formatted_tracks = []
        for tid, dtype, stat, tlevel, speed, appr, restr in tracks:
            formatted_tracks.append({
                "track_id": tid,
                "drone_type": dtype or "UNKNOWN",
                "status": stat or "TRACKED",
                "threat_level": tlevel or "LOW",
                "speed_kmh": speed or 0,
                "is_approaching": appr,
                "in_restricted_zone": restr
            })

        data["recent_radar_tracks"] = formatted_tracks
        return data, len(tracks)

    async def _get_assets_context(self, q_lower: str) -> Tuple[Dict[str, Any], int]:
        data: Dict[str, Any] = {}

        # Access-control doors are added through the admin portal into their
        # own table (AccessDoor), not the generic `assets` table, so they are
        # queried separately here and merged in as ACCESS_CONTROL-type assets.
        wants_other_type = any(
            kw in q_lower for kw in ["motion", "direction", "df", "jammer", "radar", "signal", "camera"]
        )
        wants_access_only = "access" in q_lower or "door" in q_lower

        # 1. Total assets count
        stmt_total = select(func.count(Asset.id))
        total_assets = (await self.session.execute(stmt_total)).scalar() or 0

        stmt_door_total = select(func.count(AccessDoor.id)).where(AccessDoor.is_active.is_(True))
        total_doors = (await self.session.execute(stmt_door_total)).scalar() or 0
        total_assets += total_doors

        # 2. Asset Type breakdown via SQL GROUP BY
        stmt_type = select(Asset.type, func.count(Asset.id)).group_by(Asset.type)
        type_res = (await self.session.execute(stmt_type)).all()
        type_breakdown = {str(t).upper(): cnt for t, cnt in type_res if t}
        if total_doors:
            type_breakdown["ACCESS_CONTROL"] = total_doors

        # 3. Asset Status breakdown via SQL GROUP BY
        stmt_stat = select(Asset.status, func.count(Asset.id)).group_by(Asset.status)
        stat_res = (await self.session.execute(stmt_stat)).all()
        status_breakdown = {str(st).upper(): cnt for st, cnt in stat_res if st}

        stmt_door_stat = (
            select(AccessDoor.online, func.count(AccessDoor.id))
            .where(AccessDoor.is_active.is_(True))
            .group_by(AccessDoor.online)
        )
        door_stat_res = (await self.session.execute(stmt_door_stat)).all()
        for online, cnt in door_stat_res:
            key = "ONLINE" if online else "OFFLINE"
            status_breakdown[key] = status_breakdown.get(key, 0) + cnt

        limit_n = parse_limit_from_query(q_lower, default_limit=10)
        ordinal_idx = parse_ordinal_from_query(q_lower)

        formatted_assets = []

        # 4. Target Asset Type filtering & Query (skipped entirely when the
        # query is scoped to access control / doors — those live below).
        if not wants_access_only:
            query_assets = select(
                Asset.id, Asset.name, Asset.type, Asset.status, Asset.signal_source, Asset.frequency,
                Asset.ip_address, Asset.device_code, Asset.height_m, Asset.range_m, Asset.bearing_deg, Asset.fov_deg, Asset.created_at,
                func.ST_Y(func.ST_GeomFromWKB(Asset.location)).label("lat"),
                func.ST_X(func.ST_GeomFromWKB(Asset.location)).label("lon"),
            )

            if "motion" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.type).like("%MOTION%"))
            elif "direction" in q_lower or "df" in q_lower:
                query_assets = query_assets.where(or_(func.upper(Asset.type).like("%DIRECTION%"), func.upper(Asset.type).like("%DF%")))
            elif "jammer" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.type).like("%JAMMER%"))
            elif "radar" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.type).like("%RADAR%"))
            elif "signal" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.type).like("%SIGNAL%"))
            elif "camera" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.type).like("%CAMERA%"))

            if "inactive" in q_lower or "offline" in q_lower or "degraded" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.status).in_(["INACTIVE", "OFFLINE", "DEGRADED"]))
            elif "active" in q_lower or "online" in q_lower:
                query_assets = query_assets.where(func.upper(Asset.status).in_(["ACTIVE", "ONLINE"]))

            query_assets = query_assets.order_by(Asset.name)
            asset_rows = (await self.session.execute(query_assets)).all()

            for aid, name, atype, astat, sig, freq, ip, dcode, h_m, r_m, b_deg, fov, created_at, lat, lon in asset_rows:
                formatted_assets.append({
                    "id": str(aid) if aid else None,
                    "name": name or "Unnamed Asset",
                    "type": atype or "UNKNOWN",
                    "status": astat or "UNKNOWN",
                    "signal_source": sig,
                    "frequency": freq,
                    "ip_address": ip,
                    "device_code": dcode,
                    "height_m": h_m,
                    "range_m": r_m,
                    "bearing_deg": b_deg,
                    "fov_deg": fov,
                    "created_at": created_at.strftime("%Y-%m-%d %H:%M:%S UTC") if created_at else None,
                    "latitude": float(lat) if lat is not None else None,
                    "longitude": float(lon) if lon is not None else None,
                })

        # 5. Access-control doors, included whenever the query isn't scoped to
        # another specific asset type (motion/DF/jammer/radar/signal/camera),
        # or explicitly asks for access control / doors.
        if wants_access_only or not wants_other_type:
            query_doors = select(
                AccessDoor.id, AccessDoor.name, AccessDoor.code, AccessDoor.online,
                AccessDoor.ip_address, AccessDoor.model, AccessDoor.created_at,
                AccessBuilding.latitude, AccessBuilding.longitude,
            ).outerjoin(AccessBuilding, AccessDoor.building_id == AccessBuilding.id).where(AccessDoor.is_active.is_(True))

            if "inactive" in q_lower or "offline" in q_lower or "degraded" in q_lower:
                query_doors = query_doors.where(AccessDoor.online.is_(False))
            elif "active" in q_lower or "online" in q_lower:
                query_doors = query_doors.where(AccessDoor.online.is_(True))

            query_doors = query_doors.order_by(AccessDoor.name)
            door_rows = (await self.session.execute(query_doors)).all()

            for did, dname, dcode, donline, dip, dmodel, dcreated, dlat, dlon in door_rows:
                formatted_assets.append({
                    "id": str(did) if did else None,
                    "name": dname or "Unnamed Door",
                    "type": "ACCESS_CONTROL",
                    "status": "ONLINE" if donline else "OFFLINE",
                    "signal_source": None,
                    "frequency": None,
                    "ip_address": dip,
                    "device_code": dcode,
                    "height_m": None,
                    "range_m": None,
                    "bearing_deg": None,
                    "fov_deg": None,
                    "created_at": dcreated.strftime("%Y-%m-%d %H:%M:%S UTC") if dcreated else None,
                    "latitude": float(dlat) if dlat is not None else None,
                    "longitude": float(dlon) if dlon is not None else None,
                })

        formatted_assets.sort(key=lambda a: (a["name"] or "").lower())
        matching_count = len(formatted_assets)

        if ordinal_idx is not None and 0 <= ordinal_idx < len(formatted_assets):
            selected = [formatted_assets[ordinal_idx]]
        elif limit_n is not None:
            selected = formatted_assets[:limit_n]
        else:
            selected = formatted_assets

        data["total_assets"] = total_assets
        data["matching_count"] = matching_count
        data["asset_type_breakdown"] = type_breakdown
        data["asset_status_breakdown"] = status_breakdown
        data["asset_samples"] = selected

        return data, len(selected) if selected else (matching_count if matching_count > 0 else total_assets)

