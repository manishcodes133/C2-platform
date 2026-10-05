import logging
import json
import re
import time
from typing import Dict, Any

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import SQLAlchemyError

from app.features.intelli_search.schemas import ChatRequest, ChatResponse, SourceInfo, AlertDetail, AssetDetail, GraphData, GraphDataItem
from app.features.intelli_search.context_builder import ContextBuilder
from app.features.intelli_search.ollama_client import OllamaClient

logger = logging.getLogger(__name__)

SYSTEM_PROMPT_TEMPLATE = """You are INTELL-I, the specialized AI Operations Assistant for the C2 (Command and Control) Platform.

Your primary duty is to provide clear, concise, and accurate operational answers to the operator based STRICTLY on real-time and historical C2 platform data provided in the context below.

SYSTEM INSTRUCTIONS & RULES:
1. Grounding & Truthfulness: Use ONLY the supplied C2 Platform Context data. NEVER invent, fabricate, or hallucinate alerts, cameras, incidents, or system statuses that are not explicitly present in the context.
2. Handling Missing Data: If a requested question cannot be answered from the provided context (or if the data is empty), explicitly state that the required information is currently unavailable in the C2 platform database.
3. Operational Style: Keep answers direct, professional, and SHORT — 1 to 3 sentences of plain prose. The matching records are already displayed to the operator as structured cards below your answer, so do not re-list, enumerate, or describe them one by one; just summarize (e.g. counts, severities, what stands out).
4. Timestamps & States: Include relevant UTC timestamps when available. Clearly distinguish between ACTIVE/NEW alerts and RESOLVED/ACKNOWLEDGED alerts.
5. Security & Safety: Never expose database schemas, internal code paths, passwords, secret tokens, or system credentials.
6. Plain Prose Only — NEVER output JSON, curly braces, field names (like "alert_type" or "severity"), code blocks, or any other raw/structured data format. NEVER quote a "description" value verbatim (they look like "key=value | key2=value2" event logs) — paraphrase what it means in your own words instead. Do not say things like "here is the filtered output" followed by data — describe the data in your own words instead. Also no thinking tags (<think>) or chain-of-thought headers.
7. Next-Step Follow-Up: Finish your answer with ONE natural conversational question asking what the operator wants to investigate next (e.g. 'Would you like me to inspect a specific asset, filter by status, or analyze alerts?').

================ REAL C2 PLATFORM CONTEXT ================
{context_json}
=========================================================

OPERATOR QUESTION:
"{user_question}"

Answer the question accurately based on the context provided above.
"""


# Small local models don't reliably follow the "no raw data" prompt rule, so it's
# enforced here too: if the answer looks like a structured dump rather than prose,
# it's discarded in favor of the deterministic summary below instead of showing it
# to the operator. Two shapes are checked: JSON-ish ({"key": ...}), and the raw
# "key=value | key2=value2" event-log format the DB's Alert.description field
# uses — a small model will sometimes quote that verbatim instead of paraphrasing
# it, and that format never occurs in normal prose (an "=" and a "|" together).
_JSON_DUMP_PATTERN = re.compile(r'[{\[]\s*"[A-Za-z_][A-Za-z0-9_]*"\s*:')
_RAW_EVENT_LOG_PATTERN = re.compile(r'\w+=\S+.*\|.*\w+=')


def _looks_like_data_dump(text: str) -> bool:
    if not text:
        return False
    if "```" in text:
        return True
    if _JSON_DUMP_PATTERN.search(text):
        return True
    return bool(_RAW_EVENT_LOG_PATTERN.search(text))


class IntelliSearchService:
    def __init__(self, session: AsyncSession, ollama_client: OllamaClient | None = None):
        self.session = session
        self.context_builder = ContextBuilder(session)
        self.ollama_client = ollama_client or OllamaClient()

    async def process_chat(self, request: ChatRequest) -> ChatResponse:
        user_msg = request.message.strip()
        if not user_msg:
            return ChatResponse(
                answer="",
                sources=[],
                error="Question message cannot be empty."
            )

        history_list = [{"role": h.role, "content": h.content} for h in request.history] if request.history else []

        # 1. Build C2 database context
        try:
            t_db_start = time.perf_counter()
            logger.info("[DATABASE_QUERY] database query started for: '%s'", user_msg)

            context_dict, source_list = await self.context_builder.build_context(user_msg, history=history_list)

            t_db_end = time.perf_counter()
            db_ms = int((t_db_end - t_db_start) * 1000)
            logger.info("[DATABASE_QUERY] database query completed in %dms", db_ms)

            context_json = json.dumps(context_dict, indent=2, default=str)
            context_records = sum(s["count"] for s in source_list)
            context_chars = len(context_json)
            logger.info("[AI_CONTEXT_BUILD] context records=%d, size=%d chars", context_records, context_chars)
        except SQLAlchemyError as db_exc:
            logger.exception("[DATABASE_QUERY] Database query failed: %s", db_exc)
            return ChatResponse(
                answer="PostgreSQL database query failed while attempting to retrieve platform context.",
                sources=[],
                error="Database query failure."
            )

        # Extract alert details and stats from DB context
        alerts_summary = context_dict.get("alerts_summary", {})
        raw_alert_samples = alerts_summary.get("representative_samples", [])
        total_alerts = alerts_summary.get("total_in_period", 0)

        # Extract camera details and stats from DB context
        cameras_summary = context_dict.get("cameras_summary", {})
        raw_camera_samples = cameras_summary.get("camera_samples", [])
        total_cameras = cameras_summary.get("total_cameras", len(raw_camera_samples))

        # Extract asset details and stats from DB context
        assets_summary = context_dict.get("assets_summary", {})
        raw_asset_samples = assets_summary.get("asset_samples", [])
        total_assets = assets_summary.get("matching_count", assets_summary.get("total_assets", len(raw_asset_samples)))

        q_lower = user_msg.lower()
        # An explicit "alert(s)"/"incident(s)" mention takes priority over asset-type
        # keywords: "jammer", "direction finder", and "df" are legitimate ALERT types
        # in this data too (see context_builder's alert-type filters), so "show me
        # jammer alerts" must not be misclassified as an asset query just because
        # "jammer" also appears in the asset-keyword list below.
        mentions_alerts = any(w in q_lower for w in ["alert", "alerts", "incident", "incidents"])
        # Same overloaded-keyword issue as jammer/DF above: "camera" appears in both
        # a camera-LISTING request ("list cameras") and an alerts-ANALYTICS question
        # about cameras ("which camera has the most alerts"). An explicit alert(s)
        # mention means the latter, so it must win — otherwise every alerts question
        # that happens to mention a camera gets treated as "list camera devices".
        is_camera_query = not mentions_alerts and any(w in q_lower for w in ["camera", "cameras", "vms", "offline camera", "video", "stream", "rtsp"])
        is_asset_query = not is_camera_query and not mentions_alerts and (any(w in q_lower for w in ["asset", "assets", "device", "devices", "motion detector", "direction finder", "df", "jammer", "sensor", "signal analyzer", "intersection", "second one", "first one", "third one", "this asset", "the asset"]) or (bool(raw_asset_samples) and not bool(raw_alert_samples)))
        is_top_camera_by_alerts_query = mentions_alerts and any(kw in q_lower for kw in ["which camera", "most alerts", "top camera", "highest alerts"])
        # A small local model only ever sees a handful of representative sample
        # records in its context (never the full table), so asking it to COUNT
        # is unreliable — it counts what it can see, not the real total, which
        # is already computed correctly server-side (total_in_period /
        # matching_count). Count-style questions are answered deterministically
        # below instead of trusting the model's arithmetic.
        is_count_query = any(kw in q_lower for kw in ["how many", "total number", "number of", "count of", "how much"])

        if is_camera_query:
            query_type = "list_cameras"
            total_count = total_cameras if total_cameras > 0 else len(raw_camera_samples)
            has_more = total_count > len(raw_camera_samples)
            raw_asset_display = raw_camera_samples
        elif is_asset_query:
            query_type = "asset_details" if any(w in q_lower for w in ["detail", "details", "info", "information", "second one", "first one", "status of"]) else "list_assets"
            total_count = total_assets if total_assets > 0 else len(raw_asset_samples)
            has_more = total_count > len(raw_asset_samples)
            raw_asset_display = raw_asset_samples
        else:
            query_type = "critical_alerts" if "critical" in q_lower else ("unresolved_alerts" if "unresolved" in q_lower else "general_alerts")
            total_count = total_alerts
            has_more = total_count > len(raw_alert_samples)
            raw_asset_display = raw_asset_samples if not raw_alert_samples and not is_camera_query else []

        alerts_models = [
            AlertDetail(
                id=a.get("id"),
                alert_name=a.get("alert_name"),
                alert_type=a.get("alert_type"),
                severity=a.get("severity"),
                status=a.get("status"),
                description=a.get("description"),
                created_at=a.get("created_at"),
                occurrence_count=a.get("occurrence_count"),
                location=a.get("location"),
                camera=a.get("camera"),
                latitude=a.get("latitude"),
                longitude=a.get("longitude"),
            )
            for a in raw_alert_samples
        ]

        assets_models = [
            AssetDetail(
                id=a.get("id"),
                name=a.get("name"),
                type=a.get("type", "CAMERA" if is_camera_query else "UNKNOWN"),
                status=a.get("status", "ONLINE"),
                signal_source=a.get("signal_source"),
                frequency=a.get("frequency"),
                ip_address=a.get("ip_address"),
                device_code=a.get("device_code"),
                height_m=a.get("height_m"),
                range_m=a.get("range_m"),
                bearing_deg=a.get("bearing_deg"),
                fov_deg=a.get("fov_deg"),
                location=str(a.get("location")) if a.get("location") else None,
                created_at=a.get("created_at"),
            )
            for a in raw_asset_display
        ]

        if is_top_camera_by_alerts_query:
            # "Which camera has the most alerts" doesn't map to any specific
            # alert-type filter, so context_builder falls back to a generic,
            # unfiltered sample of ALL alerts — showing that here would be
            # actively misleading directly under a "no camera-attributed
            # alerts found" (or a specific top-camera) answer that has nothing
            # to do with that generic list. This question is answered by text
            # alone; no record cards are shown unless they're actually about
            # the camera(s) in question, which the data doesn't support here.
            alerts_models = []
            assets_models = []

        if is_top_camera_by_alerts_query:
            sources_models = []
        elif is_camera_query:
            sources_models = [SourceInfo(type="cameras", count=len(assets_models) if len(assets_models) > 0 else total_cameras)]
        elif is_asset_query:
            sources_models = [SourceInfo(type="assets", count=len(assets_models) if len(assets_models) > 0 else total_assets)]
        else:
            sources_models = [SourceInfo(type=s["type"], count=s["count"]) for s in source_list]

        def _build_fallback_message() -> str:
            if is_top_camera_by_alerts_query:
                top_cameras = alerts_summary.get("top_cameras_by_alerts", [])
                if top_cameras:
                    top = top_cameras[0]
                    runner_up = (
                        f" ({top_cameras[1]['camera_name']} is next with {top_cameras[1]['alert_count']})"
                        if len(top_cameras) > 1
                        else ""
                    )
                    return (
                        f"{top['camera_name']} has the most alerts, with {top['alert_count']} recorded"
                        f"{runner_up}.\n\n"
                        f"Would you like a breakdown of the alert types for this camera, or to see the full ranking?"
                    )
                return "No camera-attributed alerts were found for this period."
            if is_camera_query and (total_cameras > 0 or len(assets_models) > 0):
                cnt = len(assets_models) if len(assets_models) > 0 else total_cameras
                return (
                    f"Found {cnt} camera(s) matching your query.\n\n"
                    f"What would you like to inspect next?"
                )
            elif is_asset_query and (total_assets > 0 or len(assets_models) > 0):
                cnt = len(assets_models) if len(assets_models) > 0 else total_assets
                return (
                    f"Found {cnt} matching asset(s).\n\n"
                    f"What would you like to inspect next?"
                )
            elif total_alerts > 0 or len(alerts_models) > 0:
                sev_bk = alerts_summary.get("severity_breakdown", {})
                crit_cnt = sev_bk.get("CRITICAL", 0)
                unres_cnt = alerts_summary.get("status_breakdown", {}).get("NEW", 0) + alerts_summary.get("status_breakdown", {}).get("ACTIVE", 0)
                return (
                    f"Found {total_alerts} matching alert(s) "
                    f"({crit_cnt} CRITICAL, {unres_cnt} UNRESOLVED).\n\n"
                    f"Would you like me to show individual alert details, analyze them by source/camera, or focus on a specific alert?"
                )
            else:
                return "I couldn't find matching data for that request."

        offset = alerts_summary.get("offset", 0)

        map_keywords = [
            "on map", "map view", "on the map", "on a map", "in map view",
            "show map", "display map", "put on map", "alerts on map", "show on map",
            "show them on a map", "see on a map", "see alerts on map", "show on the map",
            "put these alerts on the map", "can i see these alerts on a map"
        ]
        is_map_only = any(kw in q_lower for kw in map_keywords) or q_lower.strip() in ["map", "map view", "show map", "show on map"]

        graph_keywords = [
            "graph", "graphs", "chart", "charts", "trend", "trends", "analytics",
            "visualize", "visualisation", "visualization", "show as graph",
            "as a graph", "on a graph", "show alert trend"
        ]
        is_graph_only = any(kw in q_lower for kw in graph_keywords)
        graph_data = None

        if is_graph_only:
            severity_breakdown = alerts_summary.get("severity_breakdown", {})
            status_breakdown = alerts_summary.get("status_breakdown", {})
            top_cameras_list = alerts_summary.get("top_cameras_by_alerts", [])
            time_series_buckets = alerts_summary.get("time_series_buckets", [])

            if "severity" in q_lower:
                g_items = [
                    GraphDataItem(
                        label=k,
                        count=v,
                        color="#ff4d4f" if k.upper() == "CRITICAL" else ("#fa8c16" if k.upper() == "HIGH" else ("#11c1ca" if k.upper() == "MEDIUM" else "#10b981"))
                    )
                    for k, v in severity_breakdown.items()
                ]
                graph_data = GraphData(graph_type="severity", title="Alerts by Severity", total=total_alerts, data=g_items)
            elif "status" in q_lower:
                g_items = [GraphDataItem(label=k, count=v) for k, v in status_breakdown.items()]
                graph_data = GraphData(graph_type="status", title="Alerts by Status", total=total_alerts, data=g_items)
            elif any(w in q_lower for w in ["camera", "cameras", "intersection", "intersections", "source"]):
                g_items = [GraphDataItem(label=item.get("camera_name", "Unknown"), count=item.get("alert_count", 0)) for item in top_cameras_list]
                graph_data = GraphData(graph_type="camera", title="Alerts by Camera / Source", total=total_alerts, data=g_items)
            else:
                if time_series_buckets:
                    g_items = [GraphDataItem(label=item["label"], count=item["count"]) for item in time_series_buckets]
                else:
                    hour_counts = {}
                    for a in raw_alert_samples:
                        t_str = a.get("created_at", "")
                        h = t_str[11:13] + ":00" if len(t_str) >= 13 else "N/A"
                        hour_counts[h] = hour_counts.get(h, 0) + 1
                    g_items = [GraphDataItem(label=k, count=v) for k, v in sorted(hour_counts.items())]
                graph_data = GraphData(graph_type="time", title="Alerts Over Time", total=total_alerts, data=g_items)

        # Whenever there's real matching data to report (or the question explicitly
        # asks for a count), the answer is generated deterministically from the
        # server-computed totals instead of the LLM. This isn't limited to
        # "how many"-phrased questions: a small local model only ever sees a
        # handful of representative sample records in its context — never the
        # real total — so it will confidently state a wrong number (e.g. "there
        # are 4 radar alerts" when the real total is 350) any time it describes
        # the dataset, regardless of how the question was phrased. The model
        # cannot be prompted into reliable arithmetic over data it can't fully
        # see, so numeric claims about the dataset are never left to it.
        has_structured_results = bool(alerts_models) or bool(assets_models)
        if is_count_query or is_top_camera_by_alerts_query or has_structured_results:
            logger.info("[INTELL-I] Data-bearing query answered deterministically, skipping Ollama")
            return ChatResponse(
                answer=_build_fallback_message(),
                sources=sources_models,
                error=None,
                total_count=total_count,
                total_alerts_count=total_alerts,
                total_assets_count=total_cameras if is_camera_query else total_assets,
                alerts=alerts_models,
                assets=assets_models,
                has_more=has_more,
                query_type=query_type,
                is_map_only=is_map_only,
                is_graph_only=is_graph_only,
                graph_data=graph_data,
                offset=offset,
            )

        # 2. Build system prompt with context
        system_prompt = SYSTEM_PROMPT_TEMPLATE.format(
            context_json=context_json,
            user_question=user_msg
        )

        # 3. Request answer from local Ollama LLM
        try:
            t_ollama_start = time.perf_counter()
            logger.info("[OLLAMA_REQUEST] Ollama request started")

            ollama_result = await self.ollama_client.generate_response(
                system_prompt=system_prompt,
                user_message=user_msg
            )

            t_ollama_end = time.perf_counter()
            ollama_ms = int((t_ollama_end - t_ollama_start) * 1000)
            logger.info("[AI_RESPONSE] Ollama response completed in %dms", ollama_ms)

            if not ollama_result["success"]:
                fallback_msg = _build_fallback_message()
                if offset >= total_alerts and total_alerts > 0:
                    fallback_msg = f"Showing alerts {total_alerts} of {total_alerts}. There are no more matching alerts for this query."
                return ChatResponse(
                    answer=fallback_msg,
                    sources=sources_models,
                    error=ollama_result["error"],
                    total_count=total_count,
                    total_alerts_count=total_alerts,
                    total_assets_count=total_cameras if is_camera_query else total_assets,
                    alerts=alerts_models,
                    assets=assets_models,
                    has_more=has_more,
                    query_type=query_type,
                    is_map_only=is_map_only,
                    is_graph_only=is_graph_only,
                    graph_data=graph_data,
                    offset=offset,
                )

            final_answer = ollama_result["answer"]
            if offset >= total_alerts and total_alerts > 0:
                final_answer = f"Showing alerts {total_alerts} of {total_alerts}. There are no more matching alerts for this query."
            elif _looks_like_data_dump(final_answer):
                logger.warning("[INTELL-I] Ollama answer looked like a raw data dump; using deterministic summary instead")
                final_answer = _build_fallback_message()
            elif not final_answer or not final_answer.strip() or final_answer.strip() == "I couldn't find matching data for that request.":
                if (assets_models and len(assets_models) > 0) or (alerts_models and len(alerts_models) > 0):
                    final_answer = _build_fallback_message()

            return ChatResponse(
                answer=final_answer,
                sources=sources_models,
                error=None,
                total_count=total_count,
                total_alerts_count=total_alerts,
                total_assets_count=total_cameras if is_camera_query else total_assets,
                alerts=alerts_models,
                assets=assets_models,
                has_more=has_more,
                query_type=query_type,
                is_map_only=is_map_only,
                is_graph_only=is_graph_only,
                graph_data=graph_data,
                offset=offset,
            )
        except Exception as exc:
            logger.exception("[INTELL-I] Error invoking Ollama client: %s", exc)
            fallback_msg = _build_fallback_message()
            if offset >= total_alerts and total_alerts > 0:
                fallback_msg = f"Showing alerts {total_alerts} of {total_alerts}. There are no more matching alerts for this query."

            return ChatResponse(
                answer=fallback_msg,
                sources=sources_models,
                error="Internal AI service error.",
                total_count=total_count,
                total_alerts_count=total_alerts,
                total_assets_count=total_cameras if is_camera_query else total_assets,
                alerts=alerts_models,
                assets=assets_models,
                has_more=has_more,
                query_type=query_type,
                is_map_only=is_map_only,
                is_graph_only=is_graph_only,
                graph_data=graph_data,
                offset=offset,
            )

    async def get_asset_count(self) -> int:
        from sqlalchemy import select, func
        from app.models import Asset
        from app.modules.access_control.models import AccessDoor
        try:
            stmt = select(func.count(Asset.id))
            asset_count = (await self.session.execute(stmt)).scalar() or 0

            door_stmt = select(func.count(AccessDoor.id)).where(AccessDoor.is_active.is_(True))
            door_count = (await self.session.execute(door_stmt)).scalar() or 0

            return asset_count + door_count
        except Exception as exc:
            logger.exception("[INTELL-I] Failed to query total asset count: %s", exc)
            return 0



