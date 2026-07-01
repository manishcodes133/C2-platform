import os
import csv
import tempfile


from datetime import datetime, time

from sqlalchemy import select, func, literal, text ,case
from sqlalchemy.ext.asyncio import AsyncSession

from datetime import datetime, timedelta
# from app.models import Alert

from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import (
    SimpleDocTemplate,
    Table,
    TableStyle,
    Paragraph,
    Spacer,
)

from app.models import (
    RFSignal,
    Alert,
    Asset,
    Report,
    SopInstance,
    SopStepInstance,
    AssetLiveStatus,
)

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Border, Side, Alignment
from openpyxl.utils import get_column_letter




# =========================================================
# STATISTICAL REPORT
# =========================================================

async def build_statistical_report(period_start, period_end, db: AsyncSession):
    base_query = select(RFSignal).where(
        RFSignal.detected_at >= period_start,
        RFSignal.detected_at <= period_end,
    )

    total_signals = await db.scalar(
        select(func.count()).select_from(base_query.subquery())
    )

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


# =========================================================
# EOB REPORT
# =========================================================

async def generate_eob(period_start, period_end, eob_type, db: AsyncSession):
    query = (
        select(
            RFSignal.modulation,
            func.avg(RFSignal.frequency).label("avg_frequency"),
            func.count(RFSignal.id).label("count_signals"),
            func.avg(RFSignal.confidence).label("avg_confidence"),
        )
        .where(
            RFSignal.detected_at >= period_start,
            RFSignal.detected_at <= period_end,
        )
        .group_by(RFSignal.modulation)
        .order_by(func.count(RFSignal.id).desc())
    )

    rows = (await db.execute(query)).all()

    entries = []

    for idx, row in enumerate(rows, start=1):
        threat_level = (
            "HIGH"
            if row.count_signals > 100
            else "MEDIUM"
            if row.count_signals > 30
            else "LOW"
        )

        entries.append(
            {
                "emitter_designation": f"{eob_type}-EM-{idx:03d}",
                "assessed_capability": f"{row.modulation} / {round(row.avg_frequency or 0, 2)} Hz",
                "threat_level": threat_level,
                "confidence": float(row.avg_confidence or 0.5),
            }
        )

    return entries


# =========================================================
# REPORTING DASHBOARD DATA
# =========================================================
 
async def get_reporting_dashboard_data(
    db,
    module: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    from_date=None,
    to_date=None,
):
    filters = []
 
    if module:
        filters.append(Alert.alert_type == module)
 
    if severity:
        filters.append(Alert.severity == severity)
 
    if status:
        filters.append(Alert.status == status)
 
    if from_date:
        filters.append(Alert.created_at >= from_date)
 
    if to_date:
        filters.append(Alert.created_at <= to_date)
 
    result = await db.execute(
        select(
            func.count(Alert.id).label("total_alerts"),
            func.sum(case((Alert.severity == "CRITICAL", 1), else_=0)).label("critical_alerts"),
            func.sum(case((Alert.status != "RESOLVED", 1), else_=0)).label("active_incidents"),
        ).where(*filters)
    )
 
    row = result.one()
 
    by_module_result = await db.execute(
        select(Alert.alert_type, func.count(Alert.id))
        .where(*filters)
        .group_by(Alert.alert_type)
    )
 
    by_severity_result = await db.execute(
        select(Alert.severity, func.count(Alert.id))
        .where(*filters)
        .group_by(Alert.severity)
    )
 
    # ✅ Alert Trend Data
    # ✅ Alert Trend Data
    bucket_subquery = (
    select(
        func.date_trunc("day", Alert.created_at).label("bucket"),
        Alert.id.label("alert_id"),
        Alert.severity.label("severity"),
    )
    .where(*filters)
    .subquery()
)

    trend_result = await db.execute(
    select(
        bucket_subquery.c.bucket.label("bucket"),
        func.count(bucket_subquery.c.alert_id).label("total"),
        func.sum(
            case(
                (bucket_subquery.c.severity == "CRITICAL", 1),
                else_=0,
            )
        ).label("critical"),
    )
    .group_by(bucket_subquery.c.bucket)
    .order_by(bucket_subquery.c.bucket)
)

    trend_data = [
    {
        "time": row.bucket.strftime("%d %b") if row.bucket else "-",
        "total": row.total or 0,
        "critical": row.critical or 0,
    }
    for row in trend_result.all()
]


# ✅ Recent Reports From DB
    reports_result = await db.execute(
    select(Report)
    .order_by(Report.generated_at.desc())
    .limit(5)
)

    report_rows = reports_result.scalars().all()

    reports = [
    {
        "id": str(report.id),
        "reportId": str(report.id),
        "name": report.parameters.get("name", report.report_type)
        if report.parameters else report.report_type,
        "type": report.report_type,
        "status": "GENERATED" if report.artifact_uri else "FAILED",
        "format": report.parameters.get("format", "PDF")
        if report.parameters else "PDF",
        "generatedAt": report.generated_at.isoformat()
        if report.generated_at else None,
        "downloadUrl": f"/reports/download/{report.id}",
    }
    for report in report_rows
]

    trend_result = await db.execute(
    select(
        bucket_subquery.c.bucket.label("date"),
        func.count(bucket_subquery.c.alert_id).label("count"),
    )
    .group_by(bucket_subquery.c.bucket)
    .order_by(bucket_subquery.c.bucket)
) 
    trend_data = [
        {
            "date": item.date.strftime("%d %b") if item.date else "",
            "count": item.count,
        }
        for item in trend_result.all()
    ]
 
    # ✅ Unified Alert Feed records
    alert_feed_result = await db.execute(
        select(Alert)
        .where(*filters)
        .order_by(Alert.created_at.desc())
        .limit(10)
    )
 
    alerts = alert_feed_result.scalars().all()
 
    alert_feed = [
        {
            "id": str(alert.id),
            "title": getattr(alert, "title", None) or getattr(alert, "alert_type", "Alert"),
            "module": getattr(alert, "alert_type", "UNKNOWN"),
            "severity": getattr(alert, "severity", "LOW"),
            "status": getattr(alert, "status", "NEW"),
            "source": getattr(alert, "source_device", None) or getattr(alert, "source", "N/A"),
            "time": alert.created_at.isoformat() if alert.created_at else None,
        }
        for alert in alerts
    ]
 
    # ✅ Recent Reports
    # For now this is empty because Report model/table is not connected here.
    # Once you share your Report model, we can connect it to DB.
    reports = []
 
    return {
        "totalAlerts": row.total_alerts or 0,
        "criticalAlerts": row.critical_alerts or 0,
        "activeIncidents": row.active_incidents or 0,
 
        "alertsByModule": [
            {"module": item[0], "count": item[1]}
            for item in by_module_result.all()
        ],
 
        "alertsBySeverity": [
            {"severity": item[0], "count": item[1]}
            for item in by_severity_result.all()
        ],
 
        "alertFeed": alert_feed,
        "reports": reports,
        "trendData": trend_data,
        "missions": [],
    }
 
 
# =========================================================
# MODULE ALERTS
# =========================================================

async def get_module_alerts(db: AsyncSession):
    query = (
        select(
            Alert.alert_type.label("module"),
            func.count(Alert.id).label("count"),
        )
        .group_by(Alert.alert_type)
        .order_by(func.count(Alert.id).desc())
        .limit(8)
    )

    rows = (await db.execute(query)).all()

    colors_list = [
        "#ef4444",
        "#f97316",
        "#fb923c",
        "#8b5cf6",
        "#3b82f6",
        "#06b6d4",
        "#22c55e",
    ]

    return [
        {
            "module": row.module or "Unknown",
            "count": row.count or 0,
            "color": colors_list[index % len(colors_list)],
        }
        for index, row in enumerate(rows)
    ]


# =========================================================
# SEVERITY DISTRIBUTION
# =========================================================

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
            "percentage": (
                f"{round(((row.count or 0) / total_alerts) * 100, 1)}%"
                if total_alerts
                else "0%"
            ),
            "color": color_map.get(row.severity or "low", "#94a3b8"),
        }
        for row in rows
    ]


# =========================================================
# ALERT TREND
# =========================================================

async def get_alert_trend(db: AsyncSession):
    query = text(
        """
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
        """
    )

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


# =========================================================
# ALERT FEED
# =========================================================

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
            "time": row.created_at.strftime("%H:%M:%S")
            if row.created_at
            else "N/A",
            "module": row.alert_type or "Unknown",
            "severity": row.severity.lower() if row.severity else "low",
            "alert": row.alert_name or "Alert",
            "source": row.asset_name or row.device_code or "Unknown",
            "sector": "N/A",
            "status": row.status or "NEW",
        }
        for row in rows
    ]


#alerts Trends 
async def get_alert_trend_data(
    db,
    module: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    from_date=None,
    to_date=None,
):
    filters = []

    # Apply date filter ONLY when user selects date
    if from_date:
        filters.append(Alert.created_at >= from_date)

    if to_date:
        filters.append(Alert.created_at <= to_date)

    # Apply other filters ONLY when selected
    if module:
        filters.append(Alert.alert_type == module)

    if severity:
        filters.append(Alert.severity == severity)

    if status:
        filters.append(Alert.status == status)

    # Group by day for all data
    bucket = func.date_trunc("day", Alert.created_at).label("bucket")

    query = (
        select(
            bucket,
            func.count(Alert.id).label("total"),
            func.sum(
                case((Alert.severity == "CRITICAL", 1), else_=0)
            ).label("critical"),
        )
        .where(*filters)
        .group_by(bucket)
        .order_by(bucket)
    )

    result = await db.execute(query)
    rows = result.all()

    return [
        {
            "time": row.bucket.strftime("%d %b") if row.bucket else "-",
            "total": row.total or 0,
            "critical": row.critical or 0,
        }
        for row in rows
    ]

# =========================================================
# RECENT REPORTS
# =========================================================

async def get_recent_reports(db: AsyncSession):
    query = select(Report).order_by(Report.generated_at.desc()).limit(5)

    reports = (await db.execute(query)).scalars().all()

    return [
        {
            "id": str(report.id),
            "name": f"{report.report_type} Report",
            "type": report.report_type,
            "generated": report.generated_at.strftime("%d %b %Y %H:%M")
            if report.generated_at
            else "N/A",
            "status": "Completed" if report.artifact_uri else "Generated",
        }
        for report in reports
    ]


# =========================================================
# MISSION / SOP OVERVIEW
# =========================================================

async def get_mission_overview(db: AsyncSession):
    query = select(SopInstance).order_by(SopInstance.launched_at.desc()).limit(5)

    missions = (await db.execute(query)).scalars().all()

    output = []

    for mission in missions:
        total_steps = await db.scalar(
            select(func.count(SopStepInstance.id)).where(
                SopStepInstance.sop_id == mission.id
            )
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
                "startTime": mission.launched_at.strftime("%d %b %Y %H:%M")
                if mission.launched_at
                else "N/A",
                "status": mission.status,
                "progress": progress,
            }
        )

    return output


# =========================================================
# EXPORT REPORTS
# =========================================================

async def generate_report_file(
    db: AsyncSession,
    format: str,
    from_date: str,
    to_date: str,
):
    rows = await fetch_export_rows(db, from_date, to_date)
    export_format = format.lower()

    if export_format == "pdf":
        return generate_pdf_report(rows, from_date, to_date)

    if export_format == "csv":
        return generate_csv_report(rows, from_date, to_date)

    if export_format in ["excel", "xlsx"]:
        return generate_excel_report(rows, from_date, to_date)

    return generate_csv_report(rows, from_date, to_date)

# =========================================================
# EXPORT ROWS
# =========================================================

async def fetch_export_rows(
    db: AsyncSession,
    from_date: str,
    to_date: str,
):
    start_dt = datetime.combine(
        datetime.fromisoformat(from_date).date(),
        time.min,
    )

    end_dt = datetime.combine(
        datetime.fromisoformat(to_date).date(),
        time.max,
    )

    # 1. ALERT RECORDS
    alert_query = (
        select(
            Alert.created_at,
            Alert.alert_name,
            Alert.alert_type,
            Alert.severity,
            Alert.status,
            Asset.name.label("asset_name"),
            Asset.device_code.label("device_code"),
        )
        .outerjoin(Asset, Asset.id == Alert.asset_id)
        .where(Alert.created_at >= start_dt)
        .where(Alert.created_at <= end_dt)
        .order_by(Alert.created_at.desc())
    )

    alert_rows = (await db.execute(alert_query)).all()

    export_rows = [
        {
            "date_time": row.created_at.strftime("%d/%m/%Y %H:%M")
            if row.created_at
            else "N/A",
            "module": row.alert_type or "Alert",
            "alert": row.alert_name or "Alert Detected",
            "severity": row.severity or "low",
            "status": row.status or "NEW",
            "source": row.asset_name or row.device_code or "Unknown",
        }
        for row in alert_rows
    ]

    # 2. SOP / MISSION RECORDS
    mission_query = (
        select(
            SopInstance.launched_at,
            SopInstance.sop_code,
            SopInstance.status,
        )
        .where(SopInstance.launched_at >= start_dt)
        .where(SopInstance.launched_at <= end_dt)
        .order_by(SopInstance.launched_at.desc())
    )

    mission_rows = (await db.execute(mission_query)).all()

    export_rows.extend(
        [
            {
                "date_time": row.launched_at.strftime("%d/%m/%Y %H:%M")
                if row.launched_at
                else "N/A",
                "module": "SOP / Mission",
                "alert": row.sop_code or "SOP Mission",
                "severity": "medium",
                "status": row.status or "IN_PROGRESS",
                "source": "Operational",
            }
            for row in mission_rows
        ]
    )

    print("EXPORT FROM:", start_dt)
    print("EXPORT TO:", end_dt)
    print("ALERT ROW COUNT:", len(alert_rows))
    print("MISSION ROW COUNT:", len(mission_rows))
    print("TOTAL EXPORT ROW COUNT:", len(export_rows))

    return export_rows

# =========================================================
# PDF REPORT
# =========================================================

def generate_pdf_report(rows, from_date, to_date):
    file_path = os.path.join(
        tempfile.gettempdir(),
        f"c4isr_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf",
    )

    doc = SimpleDocTemplate(
        file_path,
        pagesize=landscape(A4),
        rightMargin=26,
        leftMargin=26,
        topMargin=26,
        bottomMargin=32,
    )

    styles = getSampleStyleSheet()
    elements = []

    title = Paragraph(
        """
        <font color='#11C1CA' size='22'>
        <b>C4ISR COMMAND & CONTROL REPORT</b>
        </font>
        """,
        styles["Title"],
    )

    subtitle = Paragraph(
        """
        <font color='#64748b' size='10'>
        REAL-TIME OPERATIONAL INTELLIGENCE EXPORT
        </font>
        """,
        styles["Normal"],
    )

    classification = Paragraph(
        """
        <font color='#ef4444' size='11'>
        <b>CLASSIFICATION: CONFIDENTIAL</b>
        </font>
        """,
        styles["Normal"],
    )

    meta = Paragraph(
        f"""
        <br/>
        <b>Generated:</b> {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}
        <br/>
        <b>Records:</b> {len(rows)}
        <br/>
        <b>Reporting Period:</b> {from_date} → {to_date}
        <br/>
        <b>Generated By:</b> C4ISR Reporting Dashboard
        """,
        styles["Normal"],
    )

    elements.append(title)
    elements.append(subtitle)
    elements.append(Spacer(1, 8))
    elements.append(classification)
    elements.append(Spacer(1, 8))
    elements.append(meta)
    elements.append(Spacer(1, 18))

    summary_data = [
        ["Total Records", "Critical", "High", "Medium", "Low"],
        [
            str(len(rows)),
            str(sum(1 for row in rows if str(row["severity"]).lower() == "critical")),
            str(sum(1 for row in rows if str(row["severity"]).lower() == "high")),
            str(sum(1 for row in rows if str(row["severity"]).lower() == "medium")),
            str(sum(1 for row in rows if str(row["severity"]).lower() == "low")),
        ],
    ]

    summary_table = Table(summary_data, colWidths=[130, 100, 100, 100, 100])

    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#11C1CA")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#f8fafc")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
            ]
        )
    )

    elements.append(summary_table)
    elements.append(Spacer(1, 18))

    table_data = [
        ["Date/Time", "Module", "Alert", "Severity", "Status", "Source"]
    ]

    if rows:
        for row in rows:
            table_data.append(
                [
                    row["date_time"],
                    row["module"],
                    row["alert"],
                    row["severity"],
                    row["status"],
                    row["source"],
                ]
            )
    else:
        table_data.append(["No records found", "-", "-", "-", "-", "-"])

    table = Table(
        table_data,
        repeatRows=1,
        colWidths=[120, 90, 230, 80, 100, 150],
    )

    style = TableStyle(
        [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#11C1CA")),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 9),
            ("ALIGN", (0, 0), (-1, -1), "LEFT"),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 10),
            ("TOPPADDING", (0, 0), (-1, 0), 10),
            ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cbd5e1")),
            ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
            ("FONTSIZE", (0, 1), (-1, -1), 8),
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -1),
                [
                    colors.HexColor("#f8fafc"),
                    colors.HexColor("#eef2f7"),
                ],
            ),
        ]
    )

    for index, row in enumerate(rows, start=1):
        severity = str(row["severity"]).lower()

        if severity == "critical":
            style.add(
                "TEXTCOLOR",
                (0, index),
                (-1, index),
                colors.HexColor("#ef4444"),
            )
            style.add(
                "FONTNAME",
                (0, index),
                (-1, index),
                "Helvetica-Bold",
            )

        elif severity == "high":
            style.add(
                "TEXTCOLOR",
                (0, index),
                (-1, index),
                colors.HexColor("#f97316"),
            )

        elif severity == "medium":
            style.add(
                "TEXTCOLOR",
                (0, index),
                (-1, index),
                colors.HexColor("#ca8a04"),
            )

        elif severity == "low":
            style.add(
                "TEXTCOLOR",
                (0, index),
                (-1, index),
                colors.HexColor("#2563eb"),
            )

    table.setStyle(style)
    elements.append(table)

    doc.build(
        elements,
        onFirstPage=add_pdf_footer,
        onLaterPages=add_pdf_footer,
    )

    return file_path


# =========================================================
# PDF FOOTER
# =========================================================

def add_pdf_footer(canvas, doc):
    canvas.saveState()

    width, height = landscape(A4)

    canvas.setFont("Helvetica-Bold", 46)
    canvas.setFillColor(colors.Color(0.7, 0.7, 0.7, alpha=0.16))
    canvas.translate(width / 2, height / 2)
    canvas.rotate(35)
    canvas.drawCentredString(0, 0, "CONFIDENTIAL")

    canvas.restoreState()

    canvas.saveState()

    canvas.setFont("Helvetica-Bold", 8)
    canvas.setFillColor(colors.HexColor("#64748b"))
    canvas.drawString(26, 18, "Generated from C4ISR Reporting Dashboard")

    canvas.setFillColor(colors.HexColor("#ef4444"))
    canvas.drawRightString(width - 26, 18, "CONFIDENTIAL")

    canvas.restoreState()


# =========================================================
# CSV REPORT
# =========================================================

def generate_csv_report(rows, from_date, to_date):
    file_path = os.path.join(
        tempfile.gettempdir(),
        f"c4isr_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv",
    )

    total = len(rows)
    critical = sum(1 for row in rows if str(row["severity"]).lower() == "critical")
    high = sum(1 for row in rows if str(row["severity"]).lower() == "high")
    medium = sum(1 for row in rows if str(row["severity"]).lower() == "medium")
    low = sum(1 for row in rows if str(row["severity"]).lower() == "low")

    with open(file_path, "w", newline="", encoding="utf-8-sig") as file:
        writer = csv.writer(file)

        writer.writerow(["============================================================"])
        writer.writerow(["C4ISR COMMAND & CONTROL REPORT"])
        writer.writerow(["REAL-TIME OPERATIONAL INTELLIGENCE EXPORT"])
        writer.writerow(["CLASSIFICATION: CONFIDENTIAL"])
        writer.writerow(["============================================================"])
        writer.writerow([])

        writer.writerow(["REPORT METADATA"])
        writer.writerow(["Generated At", datetime.now().strftime("%d/%m/%Y %H:%M:%S")])
        writer.writerow(["Reporting Period", f"{from_date} to {to_date}"])
        writer.writerow(["Generated By", "C4ISR Reporting Dashboard"])
        writer.writerow(["Total Records", total])
        writer.writerow([])

        writer.writerow(["SUMMARY"])
        writer.writerow(["Metric", "Value"])
        writer.writerow(["Total Records", total])
        writer.writerow(["Critical Alerts", critical])
        writer.writerow(["High Alerts", high])
        writer.writerow(["Medium Alerts", medium])
        writer.writerow(["Low Alerts", low])
        writer.writerow([])

        writer.writerow(["DETAILED RECORDS"])
        writer.writerow(["S.No", "Date/Time", "Module", "Alert", "Severity", "Status", "Source"])

        if rows:
            for index, row in enumerate(rows, start=1):
                writer.writerow(
                    [
                        index,
                        row["date_time"],
                        row["module"],
                        row["alert"],
                        row["severity"],
                        row["status"],
                        row["source"],
                    ]
                )
        else:
            writer.writerow([1, "No records found", "-", "-", "-", "-", "-"])

        writer.writerow([])
        writer.writerow(["============================================================"])
        writer.writerow(["Generated from C4ISR Reporting Dashboard"])
        writer.writerow(["CONFIDENTIAL"])
        writer.writerow(["============================================================"])

    return file_path
def generate_excel_report(rows, from_date, to_date):
    file_path = os.path.join(
        tempfile.gettempdir(),
        f"c4isr_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx",
    )

    wb = Workbook()
    ws = wb.active
    ws.title = "C4ISR Report"

    dark_fill = PatternFill("solid", fgColor="0F172A")
    cyan_fill = PatternFill("solid", fgColor="11C1CA")
    light_fill = PatternFill("solid", fgColor="F8FAFC")
    alt_fill = PatternFill("solid", fgColor="EEF2F7")
    red_fill = PatternFill("solid", fgColor="FEE2E2")

    white_font = Font(color="FFFFFF", bold=True)
    cyan_font = Font(color="11C1CA", bold=True)
    red_font = Font(color="EF4444", bold=True)
    title_font = Font(color="11C1CA", bold=True, size=18)
    normal_bold = Font(bold=True)

    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    ws.merge_cells("A1:F1")
    ws["A1"] = "C4ISR COMMAND & CONTROL REPORT"
    ws["A1"].font = title_font
    ws["A1"].alignment = Alignment(horizontal="center")

    ws.merge_cells("A2:F2")
    ws["A2"] = "REAL-TIME OPERATIONAL INTELLIGENCE EXPORT"
    ws["A2"].font = Font(color="64748B", bold=True)
    ws["A2"].alignment = Alignment(horizontal="center")

    ws.merge_cells("A3:F3")
    ws["A3"] = "CLASSIFICATION: CONFIDENTIAL"
    ws["A3"].font = red_font
    ws["A3"].alignment = Alignment(horizontal="center")

    ws["A5"] = "Generated"
    ws["B5"] = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    ws["A6"] = "Reporting Period"
    ws["B6"] = f"{from_date} → {to_date}"
    ws["A7"] = "Generated By"
    ws["B7"] = "C4ISR Reporting Dashboard"
    ws["A8"] = "Total Records"
    ws["B8"] = len(rows)

    for row in range(5, 9):
        ws[f"A{row}"].font = normal_bold

    summary_start = 10
    ws.append([])
    ws.append(["Total Records", "Critical", "High", "Medium", "Low"])

    ws.append([
        len(rows),
        sum(1 for r in rows if str(r["severity"]).lower() == "critical"),
        sum(1 for r in rows if str(r["severity"]).lower() == "high"),
        sum(1 for r in rows if str(r["severity"]).lower() == "medium"),
        sum(1 for r in rows if str(r["severity"]).lower() == "low"),
    ])

    for cell in ws[summary_start + 1]:
        cell.fill = dark_fill
        cell.font = cyan_font
        cell.border = thin_border
        cell.alignment = Alignment(horizontal="center")

    for cell in ws[summary_start + 2]:
        cell.fill = light_fill
        cell.border = thin_border
        cell.alignment = Alignment(horizontal="center")

    table_start = 15
    headers = ["Date/Time", "Module", "Alert", "Severity", "Status", "Source"]

    for col, header in enumerate(headers, start=1):
        cell = ws.cell(row=table_start, column=col)
        cell.value = header
        cell.fill = dark_fill
        cell.font = cyan_font
        cell.border = thin_border
        cell.alignment = Alignment(horizontal="center")

    if rows:
        for index, item in enumerate(rows, start=table_start + 1):
            values = [
                item["date_time"],
                item["module"],
                item["alert"],
                item["severity"],
                item["status"],
                item["source"],
            ]

            for col, value in enumerate(values, start=1):
                cell = ws.cell(row=index, column=col)
                cell.value = value
                cell.border = thin_border
                cell.alignment = Alignment(vertical="center")

                cell.fill = alt_fill if index % 2 == 0 else light_fill

                if str(item["severity"]).lower() == "critical":
                    cell.fill = red_fill
                    cell.font = red_font
    else:
        ws.append(["No records found", "-", "-", "-", "-", "-"])

    footer_row = ws.max_row + 3
    ws.merge_cells(start_row=footer_row, start_column=1, end_row=footer_row, end_column=6)
    ws.cell(row=footer_row, column=1).value = "Generated from C4ISR Reporting Dashboard | CONFIDENTIAL"
    ws.cell(row=footer_row, column=1).font = red_font
    ws.cell(row=footer_row, column=1).alignment = Alignment(horizontal="center")

    column_widths = {
        "A": 22,
        "B": 18,
        "C": 38,
        "D": 16,
        "E": 18,
        "F": 26,
    }

    for col, width in column_widths.items():
        ws.column_dimensions[col].width = width

    ws.freeze_panes = "A16"

    wb.save(file_path)

    return file_path