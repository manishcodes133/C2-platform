"""
Radar Detection History & Target Event Log Router
Provides industrial-grade REST endpoints for querying, aggregating, and exporting
persisted radar target observations and track trajectories across multiple radar systems.
"""
from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Query, HTTPException, status
from fastapi.responses import StreamingResponse

from app.services.radar.radar_repository import radar_repository
from app.logging_config import logger

router = APIRouter(prefix="/api/radar/history", tags=["radar-history"])


def _parse_iso_datetime(dt_str: Optional[str]) -> Optional[datetime]:
    """Safely parse ISO datetime string into UTC-aware datetime object."""
    if not dt_str or not dt_str.strip():
        return None
    try:
        cleaned = dt_str.strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception as exc:
        logger.warning(f"Failed to parse datetime '{dt_str}': {exc}")
        return None


@router.get("", summary="Get paginated radar detection events")
@router.get("/", summary="Get paginated radar detection events (slash alias)")
async def get_detection_history(
    start_time: Optional[str] = Query(None, description="Start timestamp (ISO 8601 UTC)"),
    end_time: Optional[str] = Query(None, description="End timestamp (ISO 8601 UTC)"),
    radar_id: Optional[str] = Query(None, description="Filter by reporting radar ID"),
    target_id: Optional[str] = Query(None, description="Filter by target/track ID"),
    classification: Optional[str] = Query(None, description="Filter by target classification (DRONE, BIRD, AIRCRAFT, etc.)"),
    track_status: Optional[str] = Query(None, description="Filter by track status (ACTIVE, LOST, ENDED, etc.)"),
    min_range_km: Optional[float] = Query(None, ge=0, description="Minimum distance from radar in km"),
    max_range_km: Optional[float] = Query(None, ge=0, description="Maximum distance from radar in km"),
    min_speed_kmh: Optional[float] = Query(None, ge=0, description="Minimum reported speed in km/h"),
    max_speed_kmh: Optional[float] = Query(None, ge=0, description="Maximum reported speed in km/h"),
    sort_by: str = Query("timestamp", description="Sort field: timestamp, radar_name, target_id, range, speed, bearing"),
    sort_dir: str = Query("desc", description="Sort order: asc or desc"),
    page: int = Query(1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(25, ge=1, le=500, description="Items per page"),
):
    """
    Query persistent radar detection history with comprehensive multi-radar filtering,
    stable sorting, and server-side pagination.
    """
    dt_start = _parse_iso_datetime(start_time)
    dt_end = _parse_iso_datetime(end_time)

    try:
        data = await radar_repository.fetch_detection_events(
            start_time=dt_start,
            end_time=dt_end,
            radar_id=radar_id,
            target_id=target_id,
            classification=classification,
            track_status=track_status,
            min_range_km=min_range_km,
            max_range_km=max_range_km,
            min_speed_kmh=min_speed_kmh,
            max_speed_kmh=max_speed_kmh,
            sort_by=sort_by,
            sort_dir=sort_dir,
            page=page,
            page_size=page_size,
        )
        return data
    except Exception as exc:
        logger.exception("Failed to query radar detection events")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to query radar detection events: {str(exc)}",
        )


@router.get("/summary", summary="Get overall and per-radar detection statistics")
async def get_detection_summary(
    start_time: Optional[str] = Query(None, description="Start timestamp (ISO 8601 UTC)"),
    end_time: Optional[str] = Query(None, description="End timestamp (ISO 8601 UTC)"),
    radar_id: Optional[str] = Query(None, description="Optional radar filter"),
):
    """
    Returns aggregated metrics (total events, unique targets, active tracks, reporting radars)
    and breakdown per reporting radar.
    """
    dt_start = _parse_iso_datetime(start_time)
    dt_end = _parse_iso_datetime(end_time)

    try:
        summary = await radar_repository.fetch_detection_summary(
            start_time=dt_start,
            end_time=dt_end,
            radar_id=radar_id,
        )
        return summary
    except Exception as exc:
        logger.exception("Failed to compute radar detection summary")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to compute radar detection summary: {str(exc)}",
        )


@router.get("/targets/{target_id}", summary="Get chronological detection history for a specific target")
async def get_target_history(
    target_id: str,
    limit: int = Query(500, ge=1, le=2000, description="Maximum historical observations to retrieve"),
):
    """
    Returns chronological observations for target_id, demonstrating how range, speed,
    bearing, and reporting radar changed across observations over time.
    """
    try:
        events = await radar_repository.fetch_target_history(target_id=target_id, limit=limit)
        first_seen = events[0]["source_timestamp"] if events else None
        last_seen = events[-1]["source_timestamp"] if events else None
        return {
            "target_id": target_id,
            "total_observations": len(events),
            "first_seen": first_seen,
            "last_seen": last_seen,
            "events": events,
        }
    except Exception as exc:
        logger.exception(f"Failed to fetch history for target {target_id}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch history for target {target_id}: {str(exc)}",
        )


@router.get("/export", summary="Export filtered detection history to CSV")
async def export_detection_history_csv(
    start_time: Optional[str] = Query(None),
    end_time: Optional[str] = Query(None),
    radar_id: Optional[str] = Query(None),
    target_id: Optional[str] = Query(None),
    classification: Optional[str] = Query(None),
    track_status: Optional[str] = Query(None),
    min_range_km: Optional[float] = Query(None),
    max_range_km: Optional[float] = Query(None),
    min_speed_kmh: Optional[float] = Query(None),
    max_speed_kmh: Optional[float] = Query(None),
    sort_by: str = Query("timestamp"),
    sort_dir: str = Query("desc"),
):
    """
    Stream a CSV file of the filtered radar detection history containing all 13 standard columns.
    """
    dt_start = _parse_iso_datetime(start_time)
    dt_end = _parse_iso_datetime(end_time)

    try:
        # Fetch up to 5000 records for export
        result = await radar_repository.fetch_detection_events(
            start_time=dt_start,
            end_time=dt_end,
            radar_id=radar_id,
            target_id=target_id,
            classification=classification,
            track_status=track_status,
            min_range_km=min_range_km,
            max_range_km=max_range_km,
            min_speed_kmh=min_speed_kmh,
            max_speed_kmh=max_speed_kmh,
            sort_by=sort_by,
            sort_dir=sort_dir,
            page=1,
            page_size=5000,
        )
        items = result.get("items", [])

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "Event ID",
            "Timestamp (UTC)",
            "Radar Name",
            "Radar ID",
            "Target ID",
            "Classification",
            "Range (km)",
            "Range (m)",
            "Speed (km/h)",
            "Speed (m/s)",
            "Bearing (deg)",
            "Elevation (deg)",
            "Signal Quality / Confidence",
            "Track Status",
            "Last Seen",
        ])

        for row in items:
            writer.writerow([
                row.get("event_id", ""),
                row.get("source_timestamp", ""),
                row.get("radar_name", ""),
                row.get("radar_id", ""),
                row.get("target_id", ""),
                row.get("classification", ""),
                f"{row.get('range_km', 0.0):.2f}" if row.get("range_km") is not None else "N/A",
                f"{row.get('range_m', 0.0):.1f}" if row.get("range_m") is not None else "N/A",
                f"{row.get('speed_kmh', 0.0):.1f}" if row.get("speed_kmh") is not None else "N/A",
                f"{row.get('speed_mps', 0.0):.1f}" if row.get("speed_mps") is not None else "N/A",
                f"{row.get('bearing_deg', 0.0):.1f}" if row.get("bearing_deg") is not None else "N/A",
                f"{row.get('elevation_deg', 0.0):.1f}" if row.get("elevation_deg") is not None else "N/A",
                f"{row.get('confidence', 0.0) * 100:.0f}%" if row.get("confidence") is not None else "N/A",
                row.get("track_status", ""),
                row.get("last_seen", ""),
            ])

        output.seek(0)
        filename = f"radar_detection_history_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={filename}"},
        )
    except Exception as exc:
        logger.exception("Failed to export radar detection CSV")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to export detection CSV: {str(exc)}",
        )
