import os
from uuid import UUID
from sqlalchemy import select

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Report
from app.database import get_db
from app.deps import get_current_user_claims
from app.schemas import (
	StatisticalReportRequest,
	StatisticalReportResponse,
	EOBRequest,
	EOBEntryRead,
	CoverageSimulationRequest,
	CoverageSimulationResponse,
)

from app.services.report_service import (
    build_statistical_report,
    generate_eob,
    get_reporting_dashboard_data,
    generate_report_file,
    get_alert_trend_data,
    fetch_export_rows,
)

from app.services.planning_service import simulate_coverage


router = APIRouter(prefix="/reports", tags=["reports"])


def _require_operator_or_admin(claims: dict) -> None:
	role = str(claims.get("role", "")).upper()
	if role not in {"OPERATOR", "ADMIN"}:
		raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")


def _require_admin(claims: dict) -> None:
	role = str(claims.get("role", "")).upper()
	if role != "ADMIN":
		raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")


@router.post("/statistical", response_model=StatisticalReportResponse)
async def statistical_report(
	payload: StatisticalReportRequest,
	db: AsyncSession = Depends(get_db),
	claims: dict = Depends(get_current_user_claims),
):
	_require_operator_or_admin(claims)
	report = await build_statistical_report(payload.period_start, payload.period_end, db)
	return StatisticalReportResponse(**report)


@router.post("/eob", response_model=list[EOBEntryRead])
async def eob_report(
	payload: EOBRequest,
	db: AsyncSession = Depends(get_db),
	claims: dict = Depends(get_current_user_claims),
):
	_require_operator_or_admin(claims)
	rows = await generate_eob(payload.period_start, payload.period_end, payload.eob_type, db)
	return [EOBEntryRead(**row) for row in rows]


@router.post("/planning/coverage", response_model=CoverageSimulationResponse)
async def planning_coverage(
	payload: CoverageSimulationRequest,
	claims: dict = Depends(get_current_user_claims),
):
	_require_admin(claims)
	data = simulate_coverage(payload)
	return CoverageSimulationResponse(**data)


@router.get("/dashboard-summary")
async def dashboard_summary(
    module: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        return await get_reporting_dashboard_data(
            db=db,
            module=module,
            severity=severity,
            status=status,
            from_date=from_date,
            to_date=to_date,
        )
    except Exception as e:
        import traceback
        traceback.print_exc()   # <-- add this
        raise HTTPException(status_code=500, detail=str(e)) 

@router.get("/alert-trend")
async def alert_trend(
    module: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        return await get_alert_trend_data(
            db=db,
            module=module,
            severity=severity,
            status=status,
            from_date=from_date,
            to_date=to_date,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/export")
async def export_report(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    _require_operator_or_admin(claims)

    try:
        file_path = await generate_report_file(
            db=db,
            format=payload["format"],
            from_date=payload["fromDate"],
            to_date=payload["toDate"],
        )

        print("EXPORT FILE PATH:", file_path)

        if not file_path:
            raise HTTPException(status_code=500, detail="Export file path is empty")

        return FileResponse(
             path=file_path,
    		 filename=file_path.split("\\")[-1],
    	     media_type="application/octet-stream",
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
@router.post("/preview")
async def preview_report(
    payload: dict,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        rows = await fetch_export_rows(
            db=db,
            from_date=payload["fromDate"],
            to_date=payload["toDate"],
        )

        preview_rows = rows[:10]

        return {
            "totalRecords": len(rows),
            "previewRows": preview_rows,
            "columns": [
                "date_time",
                "module",
                "alert",
                "severity",
                "status",
                "source",
            ],
            "summary": {
                "totalAlerts": len(rows),
                "criticalAlerts": sum(
                    1 for row in rows if str(row["severity"]).lower() == "critical"
                ),
                "highAlerts": sum(
                    1 for row in rows if str(row["severity"]).lower() == "high"
                ),
                "mediumAlerts": sum(
                    1 for row in rows if str(row["severity"]).lower() == "medium"
                ),
                "lowAlerts": sum(
                    1 for row in rows if str(row["severity"]).lower() == "low"
                ),
            },
            "generatedAt": datetime.now().isoformat(),
        }

    except KeyError as e:
        raise HTTPException(
            status_code=422,
            detail=f"Missing required field: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate")
async def generate_report(
    payload: dict,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        file_path = await generate_report_file(
            db=db,
            format=payload["format"],
            from_date=payload["fromDate"],
            to_date=payload["toDate"],
        )

        if not file_path:
            raise HTTPException(status_code=500, detail="Report file path is empty")

        report = Report(
            report_type=payload.get("type", "Operational Summary Report"),
            period_start=datetime.fromisoformat(payload["fromDate"]),
            period_end=datetime.fromisoformat(payload["toDate"]),
            parameters={
                "name": payload.get("name", "Operational Report"),
                "format": payload.get("format", "PDF"),
                "description": payload.get("description"),
                "module": payload.get("module"),
                "severity": payload.get("severity"),
                "sector": payload.get("sector"),
                "status": payload.get("status"),
                "schedule": payload.get("schedule"),
            },
            generated_by=None,
            generated_at=datetime.now(),
            artifact_uri=file_path,
        )

        db.add(report)
        await db.commit()
        await db.refresh(report)

        return {
            "reportId": str(report.id),
            "name": payload.get("name", "Operational Report"),
            "type": report.report_type,
            "status": "GENERATED",
            "format": payload.get("format", "PDF"),
            "generatedAt": report.generated_at.isoformat(),
            "createdBy": "Operator",
            "downloadUrl": None,
            "filePath": file_path,
            "message": "Report generated and saved successfully",
        }

    except KeyError as e:
        raise HTTPException(
            status_code=422,
            detail=f"Missing required field: {str(e)}",
        )
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    
@router.post("/generate-download")
async def generate_and_download_report(
    payload: dict,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        file_path = await generate_report_file(
            db=db,
            format=payload["format"],
            from_date=payload["fromDate"],
            to_date=payload["toDate"],
        )

        if not file_path:
            raise HTTPException(status_code=500, detail="Report file path is empty")

        return FileResponse(
            path=file_path,
            filename=file_path.split("\\")[-1],
            media_type="application/octet-stream",
        )

    except KeyError as e:
        raise HTTPException(
            status_code=422,
            detail=f"Missing required field: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
@router.get("/download/{report_id}")
async def download_saved_report(
    report_id: UUID,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        result = await db.execute(
            select(Report).where(Report.id == report_id)
        )

        report = result.scalar_one_or_none()

        if not report:
            raise HTTPException(status_code=404, detail="Report not found")

        if not report.artifact_uri:
            raise HTTPException(status_code=404, detail="Report file path not found")

        if not os.path.exists(report.artifact_uri):
            raise HTTPException(status_code=404, detail="Report file not available on server")

        return FileResponse(
            path=report.artifact_uri,
            filename=os.path.basename(report.artifact_uri),
            media_type="application/octet-stream",
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
@router.get("/history")
async def get_report_history(
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims),
):
    try:
        result = await db.execute(
            select(Report).order_by(Report.generated_at.desc())
        )

        reports = result.scalars().all()

        return [
            {
                "reportId": str(report.id),
                "name": report.parameters.get("name", report.report_type)
                if report.parameters else report.report_type,
                "type": report.report_type,
                "status": "GENERATED" if report.artifact_uri else "FAILED",
                "format": report.parameters.get("format", "PDF")
                if report.parameters else "PDF",
                "generatedAt": report.generated_at.isoformat()
                if report.generated_at else None,
                "filePath": report.artifact_uri,
                "parameters": report.parameters,
                "downloadUrl": f"/reports/download/{report.id}",
            }
            for report in reports
        ]

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))