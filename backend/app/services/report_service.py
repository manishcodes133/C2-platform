from sqlalchemy import select, func, literal,text
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import (
    RFSignal,
    Alert,
    Asset,
    Report,
    SopInstance,
    SopStepInstance,
    AssetLiveStatus,
)


async def build_statistical_report(period_start, period_end, db: AsyncSession):
    base_query = select(RFSignal).where(
        RFSignal.detected_at >= period_start,
        RFSignal.detected_at <= period_end,
    )

    total_signals = await db.scalar(select(func.count()).select_from(base_query.subquery()))
    unique_modulations = await db.scalar(
        select(func.count(func.distinct(RFSignal.modulation))).where(
            RFSignal.detected_at >= period_start,
            RFSignal.detected_at <= period_end,
        )
    )
    avg_power = await db.scalar(
        select(func.avg(RFSignal.power_level)).where(
            RFSignal.detected_at >= period_start,
            RFSignal.detected_at <= period_end,
        )
    )
    max_frequency = await db.scalar(
        select(func.max(RFSignal.frequency)).where(
            RFSignal.detected_at >= period_start,
            RFSignal.detected_at <= period_end,
        )
    )

    return {
        "total_signals": total_signals or 0,
        "unique_modulations": unique_modulations or 0,
        "avg_power": float(avg_power) if avg_power is not None else None,
        "max_frequency": float(max_frequency) if max_frequency is not None else None,
    }


async def generate_eob(period_start, period_end, eob_type, db: AsyncSession):
    query = (
        select(
            RFSignal.modulation,
            func.avg(RFSignal.frequency).label("avg_frequency"),
            func.count(RFSignal.id).label("count_signals"),
            func.avg(RFSignal.confidence).label("avg_confidence"),
        )
        .where(RFSignal.detected_at >= period_start, RFSignal.detected_at <= period_end)
        .group_by(RFSignal.modulation)
        .order_by(func.count(RFSignal.id).desc())
    )
    rows = (await db.execute(query)).all()

    entries = []
    for idx, row in enumerate(rows, start=1):
        threat_level = "HIGH" if row.count_signals > 100 else "MEDIUM" if row.count_signals > 30 else "LOW"
        entries.append(
            {
                "emitter_designation": f"{eob_type}-EM-{idx:03d}",
"assessed_capability": f"{row.modulation} / {round(row.avg_frequency or 0, 2)} Hz",
"threat_level": threat_level,
                "confidence": float(row.avg_confidence or 0.5),
            }
        )

    return entries


async def get_reporting_dashboard_data(db: AsyncSession):
    total_alerts = await db.scalar(select(func.count(Alert.id))) or 0

    critical_alerts = await db.scalar(
        select(func.count(Alert.id)).where(func.lower(Alert.severity) == "critical")
    ) or 0

    active_incidents = await db.scalar(
        select(func.count(Alert.id)).where(
            Alert.status.in_(["NEW", "ACKNOWLEDGED", "IN_PROGRESS", "ACTIVE", "Active"])
        )
    ) or 0

    connected_devices = await db.scalar(select(func.count(Asset.id))) or 0

    online_devices = await db.scalar(
        select(func.count(AssetLiveStatus.asset_id)).where(AssetLiveStatus.online == True)
    ) or 0

    active_missions = await db.scalar(
        select(func.count(SopInstance.id)).where(
            SopInstance.status.in_(["IN_PROGRESS", "ACTIVE", "Active"])
        )
    ) or 0

    system_health = round((online_devices / connected_devices) * 100, 1) if connected_devices else 0

    module_alerts = await get_module_alerts(db)
    severity_data = await get_severity_distribution(db)
    trend_data = await get_alert_trend(db)
    alert_feed = await get_alert_feed(db)
    reports = await get_recent_reports(db)
    missions = await get_mission_overview(db)

    return {
        "summaryCards": [
            {"id": "total-alerts", "title": "Total Alerts", "value": str(total_alerts), "change": "Live DB", "color": "#ef4444"},
            {"id": "critical-alerts", "title": "Critical Alerts", "value": str(critical_alerts), "change": "Live DB", "color": "#f97316"},
            {"id": "active-incidents", "title": "Active Incidents", "value": str(active_incidents), "change": "Live DB", "color": "#8b5cf6"},
            {"id": "active-missions", "title": "Active Missions", "value": str(active_missions), "change": "Live DB", "color": "#22c55e"},
            {"id": "connected-devices", "title": "Connected Devices", "value": str(connected_devices), "change": f"{online_devices} online", "color": "#3b82f6"},
            {"id": "system-health", "title": "System Health", "value": f"{system_health}%", "change": "From live status", "color": "#06b6d4"},
        ],
        "moduleAlerts": module_alerts,
        "severityData": severity_data,
        "trendData": trend_data,
        "alertFeed": alert_feed,
        "reports": reports,
        "missions": missions,
        "meta": {"source": "database"},
    }


async def get_module_alerts(db: AsyncSession):
    query = (
        select(Alert.alert_type.label("module"), func.count(Alert.id).label("count"))
        .group_by(Alert.alert_type)
        .order_by(func.count(Alert.id).desc())
        .limit(8)
    )

    rows = (await db.execute(query)).all()
    colors = ["#ef4444", "#f97316", "#fb923c", "#8b5cf6", "#3b82f6", "#06b6d4", "#22c55e"]

    return [
        {"module": row.module or "Unknown", "count": row.count or 0, "color": colors[index % len(colors)]}
        for index, row in enumerate(rows)
    ]


async def get_severity_distribution(db: AsyncSession):
    total_alerts = await db.scalar(select(func.count(Alert.id))) or 0

    severity_expr = func.lower(func.coalesce(Alert.severity, literal("low")))

    query = (
        select(
            severity_expr.label("severity"),
            func.count(Alert.id).label("count"),
        )
        .group_by(severity_expr)
        .order_by(func.count(Alert.id).desc())
    )

    rows = (await db.execute(query)).all()

    color_map = {
        "critical": "#ef4444",
        "high": "#f97316",
        "medium": "#facc15",
        "low": "#3b82f6",
    }

    return [
        {
            "severity": row.severity or "low",
            "label": (row.severity or "low").capitalize(),
            "count": row.count or 0,
            "percentage": f"{round(((row.count or 0) / total_alerts) * 100, 1)}%"
            if total_alerts
            else "0%",
            "color": color_map.get(row.severity or "low", "#94a3b8"),
        }
        for row in rows
    ]

async def get_alert_trend(db: AsyncSession):
    query = text("""
        SELECT
            to_char(bucket, 'HH24:00') AS time,
            total,
            critical
        FROM (
            SELECT
                date_trunc('hour', created_at) AS bucket,
                COUNT(id) AS total,
                COUNT(id) FILTER (
                    WHERE lower(coalesce(severity, 'low')) = 'critical'
                ) AS critical
            FROM alerts
            GROUP BY bucket
            ORDER BY bucket
            LIMIT 24
        ) trend
    """)

    result = await db.execute(query)
    rows = result.mappings().all()

    return [
        {
            "time": row["time"],
            "total": row["total"] or 0,
            "critical": row["critical"] or 0,
        }
        for row in rows
    ]
async def get_alert_feed(db: AsyncSession):
    query = (
        select(
            Alert.id,
            Alert.alert_name,
            Alert.alert_type,
            Alert.severity,
            Alert.status,
            Alert.created_at,
            Asset.name.label("asset_name"),
            Asset.device_code.label("device_code"),
        )
        .outerjoin(Asset, Asset.id == Alert.asset_id)
        .order_by(Alert.created_at.desc())
        .limit(10)
    )

    rows = (await db.execute(query)).all()

    return [
        {
            "id": str(row.id),
            "time": row.created_at.strftime("%H:%M:%S") if row.created_at else "N/A",
            "module": row.alert_type or "Unknown",
            "severity": row.severity.lower() if row.severity else "low",
            "alert": row.alert_name or "Alert",
            "source": row.asset_name or row.device_code or "Unknown",
            "sector": "N/A",
            "status": row.status or "NEW",
        }
        for row in rows
    ]


async def get_recent_reports(db: AsyncSession):
    query = select(Report).order_by(Report.generated_at.desc()).limit(5)
    reports = (await db.execute(query)).scalars().all()

    return [
        {
            "id": str(report.id),
            "name": f"{report.report_type} Report",
            "type": report.report_type,
            "generated": report.generated_at.strftime("%d %b %Y %H:%M") if report.generated_at else "N/A",
            "status": "Completed" if report.artifact_uri else "Generated",
        }
        for report in reports
    ]


async def get_mission_overview(db: AsyncSession):
    query = select(SopInstance).order_by(SopInstance.launched_at.desc()).limit(5)
    missions = (await db.execute(query)).scalars().all()

    output = []

    for mission in missions:
        total_steps = await db.scalar(
            select(func.count(SopStepInstance.id)).where(SopStepInstance.sop_id == mission.id)
        ) or 0

        completed_steps = await db.scalar(
            select(func.count(SopStepInstance.id)).where(
                SopStepInstance.sop_id == mission.id,
                SopStepInstance.status == "COMPLETED",
            )
        ) or 0

        progress = round((completed_steps / total_steps) * 100) if total_steps else 0

        output.append(
            {
                "id": str(mission.id),
                "name": mission.sop_code or "SOP Mission",
                "sector": "Operational",
                "startTime": mission.launched_at.strftime("%d %b %Y %H:%M") if mission.launched_at else "N/A",
                "status": mission.status,
                "progress": progress,
            }
        )

    return output